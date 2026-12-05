import type { Athlete } from "../api/types.js";
import { type Config, loadConfig } from "../config.js";
import { saveCredentials, type SaveResult, manualSnippet } from "../configWrite.js";
import { AuthError } from "../errors.js";
import type { Env } from "../paths.js";
import type { Prompter } from "../prompter.js";
import type { FetchFn } from "./constants.js";
import type { ClientCredentials } from "./credentials.js";
import { type OpenBrowser, runAuthFlow } from "./flow.js";
import type { TokenStore } from "./tokenStore.js";

export const STRAVA_API_SETTINGS_URL = "https://www.strava.com/settings/api";

export interface SetupOptions {
  /** The loaded config (environment overrides applied). */
  config: Config;
  env: Env;
  tokenStore: TokenStore;
  fetch?: FetchFn;
  openBrowser: OpenBrowser;
  prompter: Prompter;
  print: (line: string) => void;
  /** Cache the signed-in athlete. */
  saveAthlete: (athlete: Athlete) => void;
  timeoutMs?: number;
  /** Override the callback port (tests use 0). */
  port?: number;
}

const ENV_VARS = ["STRAVA_CLIENT_ID", "STRAVA_CLIENT_SECRET"] as const;

/**
 * Guide the user through creating a Strava API application, check the
 * credentials by signing in, and save them to config.toml. Resolves with the
 * exit code. Never prints the secret or tokens.
 */
export async function runSetup(o: SetupOptions): Promise<number> {
  const { prompter, print } = o;
  const file = o.config.path;

  for (const name of ENV_VARS) {
    if (o.env[name]?.trim()) {
      print(`Note: ${name} is set, and it overrides the value in ${file}. Unset it to use what setup saves.`);
    }
  }

  // What the file itself holds, without environment overrides.
  const saved = loadConfig({ file, env: {} }).strava;
  if (saved.clientId && saved.clientSecret) {
    print(`Strava API credentials are already configured in ${file} (Client ID ${saved.clientId}).`);
    if (!(await prompter.confirm("Replace them?", false))) {
      print("Nothing changed.");
      return 0;
    }
  }

  print("");
  print("strava-tui signs in through your own Strava API application. On Strava's");
  print('"My API Application" page, fill in the form like this:');
  print("");
  print("  Application Name               anything, for example strava-tui");
  print("  Category                       any");
  print("  Website                        anything, for example http://localhost");
  print("  Authorization Callback Domain  localhost");
  print("");
  print("Once the app is created, the page shows its Client ID and Client Secret.");
  print("");
  await prompter.ask("Press Enter to open the page in your browser… ");
  try {
    await o.openBrowser(STRAVA_API_SETTINGS_URL);
    print(`If it didn't open, visit: ${STRAVA_API_SETTINGS_URL}`);
  } catch {
    print(`Couldn't open a browser automatically. Open this page by hand: ${STRAVA_API_SETTINGS_URL}`);
  }
  print("");

  let previousId: string | undefined;
  for (;;) {
    const creds = await askCredentials(prompter, print, previousId);
    print("");
    print("Checking the credentials by signing in to Strava.");
    print("If Strava shows an error about client_id instead of asking you to authorize,");
    print("press Ctrl+C and run `strava-tui setup` again.");
    print("");

    let athlete: Athlete;
    try {
      athlete = await runAuthFlow({
        config: o.config,
        credentials: creds,
        tokenStore: o.tokenStore,
        fetch: o.fetch,
        openBrowser: o.openBrowser,
        print,
        timeoutMs: o.timeoutMs,
        port: o.port,
      });
    } catch (err) {
      if (!(err instanceof AuthError)) throw err;
      print("");
      if (err.reason === "invalid_client") {
        print("Strava rejected the Client ID or Client Secret.");
        if (await prompter.confirm("Enter them again?", true)) {
          previousId = creds.clientId;
          print("");
          continue;
        }
        print("Nothing was saved.");
        return 1;
      }
      print(err.message);
      if (await prompter.confirm("Save the Client ID and Client Secret anyway?", false)) {
        if (report(save(file, creds), print)) print(`Saved the credentials to ${file}.`);
      } else {
        print("Nothing was saved.");
      }
      return 1;
    }

    const result = save(file, creds);
    o.saveAthlete(athlete);
    const saved = report(result, print);
    if (saved) print(`Saved the credentials to ${file}.`);
    print(`Signed in as ${athlete.firstname} ${athlete.lastname}.`);
    return saved ? 0 : 1;
  }
}

async function askCredentials(
  prompter: Prompter,
  print: (line: string) => void,
  previousId: string | undefined,
): Promise<ClientCredentials> {
  let clientId: string;
  for (;;) {
    const label = previousId ? `Client ID [${previousId}]: ` : "Client ID: ";
    clientId = (await prompter.ask(label, previousId)).trim();
    if (/^[1-9]\d*$/.test(clientId)) break;
    print(`The Client ID is a number, shown on ${STRAVA_API_SETTINGS_URL}. Try again.`);
  }
  let clientSecret: string;
  for (;;) {
    clientSecret = (await prompter.askSecret("Client Secret (hidden): ")).trim();
    if (clientSecret !== "") break;
    print(`The Client Secret can't be empty. Copy it from ${STRAVA_API_SETTINGS_URL} (click "show"). Try again.`);
  }
  return { clientId, clientSecret };
}

/** Write the credentials; a disk error becomes a failed result with the manual snippet. */
function save(file: string, creds: ClientCredentials): SaveResult {
  try {
    return saveCredentials(file, creds.clientId, creds.clientSecret);
  } catch (err) {
    return {
      ok: false,
      reason: `Could not write ${file}: ${(err as Error).message}`,
      snippet: manualSnippet(creds.clientId),
    };
  }
}

/** Print the manual fallback when saving failed. Returns whether it was saved. */
function report(result: SaveResult, print: (line: string) => void): boolean {
  if (result.ok) return true;
  print(result.reason);
  print("Add these lines to it by hand, with your Client Secret in place of the placeholder:");
  print("");
  for (const line of result.snippet.split("\n")) print(`  ${line}`);
  print("");
  print("(Or set the STRAVA_CLIENT_ID and STRAVA_CLIENT_SECRET environment variables.)");
  return false;
}
