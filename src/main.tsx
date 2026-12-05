import { readFileSync } from "node:fs";
import os from "node:os";
import { parseArgs } from "node:util";
import { render } from "ink";
import { App } from "./app.js";
import { StravaError } from "./api/errors.js";
import { credentialsHelp, manualCredentialsSteps } from "./auth/credentials.js";
import { logout, runAuthFlow } from "./auth/flow.js";
import { runSetup } from "./auth/setup.js";
import { AuthError, isAppError } from "./errors.js";
import { relativeTime } from "./format.js";
import type { Env } from "./paths.js";
import { createServices, type ServiceDeps, type Services } from "./services.js";
import { guessBackground, highlightFor, queryBackground } from "./terminal/background.js";

export const USAGE = `Usage: strava-tui [command]

Commands:
  (none)          Launch the interactive terminal UI
  setup           Create your Strava API app and save its credentials
  auth            Sign in to Strava (opens your browser)
  auth status     Show whether you're signed in
  logout          Sign out and revoke access
  sync            Fetch new and changed rides from Strava, then exit
  sync --full     Re-fetch all history and remove rides deleted on Strava

Options:
  -h, --help      Show this help
  -v, --version   Show the version

Environment:
  STRAVA_CLIENT_ID, STRAVA_CLIENT_SECRET   Override credentials from config.toml
  STRAVA_TUI_DEBUG=1                       Print stack traces on errors
`;

export interface Io {
  stdout: (s: string) => void;
  stderr: (s: string) => void;
  /** Both stdin and stdout are terminals. */
  isTTY: boolean;
  /** stdin is a terminal (prompts need it). */
  stdinIsTTY?: boolean;
}

/** Whether the user can answer prompts. */
const interactive = (io: Io) => io.isTTY && io.stdinIsTTY === true;

export function version(): string {
  // src/cli.tsx and dist/cli.js are both one level below package.json
  const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as { version: string };
  return pkg.version;
}

type Command = "tui" | "setup" | "auth" | "auth-status" | "logout" | "sync";

function resolveCommand(positionals: string[]): Command | undefined {
  const key = positionals.join(" ");
  const table: Record<string, Command> = {
    "": "tui",
    setup: "setup",
    auth: "auth",
    "auth status": "auth-status",
    logout: "logout",
    sync: "sync",
  };
  return table[key];
}

async function cmdSetup(s: Services, io: Io, env: Env): Promise<number> {
  if (!interactive(io)) {
    io.stderr(
      "`strava-tui setup` asks questions, so it needs an interactive terminal.\n" +
        "To configure the Strava API credentials by hand instead:\n\n" +
        manualCredentialsSteps(s.config.path) +
        "\n",
    );
    return 1;
  }
  return runSetup({
    config: s.config,
    env,
    tokenStore: s.tokenStore,
    fetch: s.fetch,
    openBrowser: s.openBrowser,
    prompter: s.prompter,
    print: (l) => io.stdout(l + "\n"),
    saveAthlete: (a) => s.repo.saveAthlete(a),
  });
}

async function cmdAuth(s: Services, io: Io, env: Env): Promise<number> {
  const { clientId, clientSecret } = s.config.strava;
  if (!clientId || !clientSecret) {
    const help = credentialsHelp(s.config.path);
    if (!interactive(io)) throw new AuthError(help, { reason: "not_configured" });
    io.stdout("Strava API credentials are not configured.\n");
    if (await s.prompter.confirm("Run setup now?", true)) {
      io.stdout("\n");
      return cmdSetup(s, io, env);
    }
    throw new AuthError(help, { reason: "not_configured" });
  }
  const athlete = await runAuthFlow({
    config: s.config,
    tokenStore: s.tokenStore,
    fetch: s.fetch,
    openBrowser: s.openBrowser,
    print: (l) => io.stdout(l + "\n"),
  });
  s.repo.saveAthlete(athlete);
  io.stdout(`\nSigned in as ${athlete.firstname} ${athlete.lastname}.\n`);
  return 0;
}

function cmdAuthStatus(s: Services, io: Io): number {
  const t = s.tokenStore.read();
  if (!t) {
    io.stdout("Not signed in. Run `strava-tui auth` to sign in.\n");
    return 1;
  }
  const now = s.clock();
  const expires = new Date(t.expiresAt * 1000);
  const cached = s.repo.getAthlete(t.athleteId);
  const expiry =
    expires > now
      ? `${expires.toLocaleString()} (${relativeTime(expires, now)})`
      : `expired ${relativeTime(expires, now)} (refreshed automatically on next use)`;
  io.stdout(
    [
      "Signed in.",
      `  Athlete:  ${t.athleteId}${cached ? ` (${cached.firstname} ${cached.lastname})` : ""}`,
      `  Scopes:   ${t.scopes.join(", ")}`,
      `  Access token expires: ${expiry}`,
      "",
    ].join("\n"),
  );
  return 0;
}

async function cmdLogout(s: Services, io: Io): Promise<number> {
  const { clientId, clientSecret } = s.config.strava;
  const credentials = clientId && clientSecret ? { clientId, clientSecret } : undefined;
  const r = await logout({ tokenStore: s.tokenStore, credentials, fetch: s.fetch });
  if (!r.wasSignedIn) io.stdout("Not signed in.\n");
  else if (r.revoked) io.stdout("Signed out and revoked strava-tui's access.\n");
  else if (r.skipped)
    io.stdout(
      "Signed out locally. No Strava API credentials are configured, so access couldn't be revoked with Strava.\n" +
        "You can revoke it at https://www.strava.com/settings/apps\n",
    );
  else
    io.stdout(
      "Signed out locally, but couldn't revoke access with Strava (offline?).\n" +
        "You can revoke it at https://www.strava.com/settings/apps\n",
    );
  return 0;
}

const count = (n: number) => n.toLocaleString("en-US");

async function cmdSync(s: Services, io: Io, full: boolean): Promise<number> {
  if (!s.tokens.isSignedIn()) {
    io.stderr(new StravaError("not_signed_in").message + "\n");
    return 1;
  }
  // Also refreshes the cached bikes, and fails fast if the session is dead.
  s.repo.saveAthlete(await s.client.getAthlete({ priority: "interactive" }));

  let phase: string | undefined;
  let printed = 0;
  let base = 0;
  const unsubscribe = s.sync.subscribe(() => {
    const st = s.sync.getState();
    if (st.status !== "syncing" || !st.phase) return;
    if (st.phase !== phase) {
      phase = st.phase;
      base = st.pages;
      printed = st.pages;
    }
    if (st.pages > printed) {
      printed = st.pages;
      io.stdout(`${phase} · page ${st.pages - base} · ${count(st.stored)} rides stored\n`);
    }
  });
  try {
    const r = await s.sync.run({ full, priority: "interactive" });
    if (r.kind === "paused") {
      io.stderr(`Sync paused to stay within the Strava rate limit; try again after ${r.until.toLocaleTimeString()}.\n`);
      return 1;
    }
    const o = r.outcome;
    io.stdout(
      `${count(o.added)} new, ${count(o.updated)} updated, ${count(o.removed)} removed · ` +
        `${count(s.repo.countActivities())} rides cached\n`,
    );
    return 0;
  } finally {
    unsubscribe();
  }
}

async function cmdTui(s: Services, io: Io): Promise<number> {
  if (!io.isTTY) {
    io.stderr("strava-tui needs an interactive terminal. Run it directly in a terminal.\n");
    return 1;
  }
  // Ask the terminal for its background before Ink takes over stdin, so the
  // selected row can be a subtle shade of it.
  const bg = (await queryBackground(process.stdin, process.stdout)) ?? guessBackground(process.env);
  const app = render(<App services={s} theme={{ selectedBg: highlightFor(bg) }} />);
  await app.waitUntilExit();
  return 0;
}

/** Run the CLI. Returns the process exit code. */
export async function main(argv: string[], io: Io, deps: ServiceDeps = {}): Promise<number> {
  const env = deps.env ?? process.env;
  const debug = env.STRAVA_TUI_DEBUG === "1";

  const options = {
    help: { type: "boolean", short: "h" },
    version: { type: "boolean", short: "v" },
    full: { type: "boolean" },
  } as const;
  let parsed: ReturnType<typeof parseArgs<{ options: typeof options; allowPositionals: true }>>;
  try {
    parsed = parseArgs({
      args: argv,
      options,
      allowPositionals: true,
      strict: true,
    });
  } catch (err) {
    io.stderr(`${(err as Error).message}\n\n${USAGE}`);
    return 2;
  }

  if (parsed.values.help) {
    io.stdout(USAGE);
    return 0;
  }
  if (parsed.values.version) {
    io.stdout(version() + "\n");
    return 0;
  }

  const command = resolveCommand(parsed.positionals);
  if (!command) {
    io.stderr(`Unknown command: ${parsed.positionals.join(" ")}\n\n${USAGE}`);
    return 2;
  }
  if (parsed.values.full && command !== "sync") {
    io.stderr(`--full only applies to \`sync\`\n\n${USAGE}`);
    return 2;
  }

  let services: Services | undefined;
  try {
    services = createServices({ ...deps, env, home: deps.home ?? os.homedir() });
    switch (command) {
      case "setup":
        return await cmdSetup(services, io, env);
      case "auth":
        return await cmdAuth(services, io, env);
      case "auth-status":
        return cmdAuthStatus(services, io);
      case "logout":
        return await cmdLogout(services, io);
      case "sync":
        return await cmdSync(services, io, parsed.values.full === true);
      case "tui":
        return await cmdTui(services, io);
    }
    return 2;
  } catch (err) {
    if (isAppError(err)) {
      io.stderr(`${err.message}\n`);
      if (debug && err.stack) io.stderr(`\n${err.stack}\n`);
      return err.exitCode;
    }
    // Unexpected: always show the stack, it's a bug.
    io.stderr(`Unexpected error: ${(err as Error)?.stack ?? String(err)}\n`);
    return 1;
  } finally {
    services?.close();
  }
}
