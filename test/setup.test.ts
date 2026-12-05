import { existsSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test, vi } from "vitest";
import { runSetup } from "../src/auth/setup.js";
import { TokenStore } from "../src/auth/tokenStore.js";
import { loadConfig } from "../src/config.js";
import { PromptAborted } from "../src/prompter.js";
import { fakeBrowser, scriptedPrompter, tokenEndpoint } from "./helpers/setup.js";
import { tmpDir } from "./helpers/tmp.js";

const SECRET = "SECRET-typed-client-secret";

async function setup(opts: {
  answers: string[];
  config?: string;
  env?: Record<string, string>;
  statuses?: number[];
  approve?: boolean;
  failSettings?: boolean;
  timeoutMs?: number;
}) {
  const dir = tmpDir();
  const file = path.join(dir, "config.toml");
  if (opts.config !== undefined) writeFileSync(file, opts.config);
  const env = opts.env ?? {};
  const config = loadConfig({ file, env });
  const tokenStore = new TokenStore(path.join(dir, "tokens.json"));
  const fetch = tokenEndpoint(...(opts.statuses ?? [200]));
  const browser = fakeBrowser({ approve: opts.approve, failSettings: opts.failSettings });
  const script = scriptedPrompter(opts.answers);
  const lines: string[] = [];
  const saveAthlete = vi.fn();
  const code = await runSetup({
    config,
    env,
    tokenStore,
    fetch,
    openBrowser: browser.openBrowser,
    prompter: script.prompter,
    print: (l) => lines.push(l),
    saveAthlete,
    port: 0,
    timeoutMs: opts.timeoutMs ?? 5000,
  });
  const output = lines.join("\n");
  return {
    code,
    file,
    output,
    transcript: script.transcript,
    remaining: script.remaining(),
    fetch,
    opened: browser.opened,
    tokenStore,
    saveAthlete,
    // Everything that reached the screen: printed lines and prompts with their visible answers.
    screen: output + "\n" + script.transcript.join("\n"),
  };
}

const fileText = (f: string) => (existsSync(f) ? readFileSync(f, "utf8") : undefined);

describe("runSetup", () => {
  test("happy path: instructions, browser, credentials checked then saved", async () => {
    const r = await setup({ answers: ["", " 12345 ", SECRET] });
    expect(r.code).toBe(0);
    expect(r.remaining).toBe(0);
    expect(r.output).toMatch(/Authorization Callback Domain\s+localhost/);
    expect(r.output).toContain("https://www.strava.com/settings/api");
    expect(r.opened[0]).toBe("https://www.strava.com/settings/api");
    const authorize = new URL(r.opened[1]!);
    expect(authorize.searchParams.get("client_id")).toBe("12345");
    expect(r.output).toMatch(/error about client_id.*\n.*Ctrl\+C/);
    expect(loadConfig({ file: r.file, env: {} }).strava).toMatchObject({ clientId: "12345", clientSecret: SECRET });
    expect(statSync(r.file).mode & 0o777).toBe(0o600);
    expect(r.tokenStore.read()).toMatchObject({ athleteId: 42 });
    expect(r.saveAthlete).toHaveBeenCalledWith(expect.objectContaining({ id: 42 }));
    expect(r.output).toContain("Signed in as Ada Lovelace.");
    expect(r.screen).not.toMatch(/SECRET-/);
  });

  test("browser can't be opened: URL printed, setup goes on", async () => {
    const r = await setup({ answers: ["", "12345", SECRET], failSettings: true });
    expect(r.code).toBe(0);
    expect(r.output).toMatch(/Open this page by hand: https:\/\/www\.strava\.com\/settings\/api/);
  });

  test("already configured and declined: nothing changes", async () => {
    const config = '[strava]\nclient_id = "12345"\nclient_secret = "old"\n';
    const r = await setup({ config, answers: [""] });
    expect(r.code).toBe(0);
    expect(r.output).toContain("Client ID 12345");
    expect(r.transcript[0]).toBe("Replace them? ");
    expect(r.output).toContain("Nothing changed.");
    expect(fileText(r.file)).toBe(config);
    expect(r.opened).toEqual([]);
  });

  test("already configured and accepted: replaced, other settings kept", async () => {
    const config = '# mine\nunits = "imperial"\n\n[strava]\nclient_id = "111"\nclient_secret = "old"\nredirect_port = 9000\n';
    const r = await setup({ config, answers: ["y", "", "222", SECRET] });
    expect(r.code).toBe(0);
    const text = fileText(r.file)!;
    expect(text).toContain("# mine");
    expect(text).toContain("redirect_port = 9000");
    expect(loadConfig({ file: r.file, env: {} })).toMatchObject({ units: "imperial", strava: { clientId: "222", clientSecret: SECRET } });
  });

  test("env override: warns, and signs in with the typed credentials", async () => {
    const r = await setup({ env: { STRAVA_CLIENT_SECRET: "from-env", STRAVA_CLIENT_ID: "999" }, answers: ["", "12345", SECRET] });
    expect(r.code).toBe(0);
    expect(r.output).toMatch(/STRAVA_CLIENT_SECRET is set, and it overrides/);
    expect(r.output).toMatch(/STRAVA_CLIENT_ID is set/);
    expect(new URL(r.opened[1]!).searchParams.get("client_id")).toBe("12345");
    const body = new URLSearchParams(String(r.fetch.mock.calls[0]![1]!.body));
    expect(body.get("client_secret")).toBe(SECRET);
  });

  test("invalid Client ID and empty secret are asked again", async () => {
    const r = await setup({ answers: ["", "abc", "0", "12345", "  ", SECRET] });
    expect(r.code).toBe(0);
    expect(r.remaining).toBe(0);
    expect(r.output.match(/The Client ID is a number, shown on https:\/\/www\.strava\.com\/settings\/api/g)).toHaveLength(2);
    expect(r.output).toContain("The Client Secret can't be empty");
    expect(loadConfig({ file: r.file, env: {} }).strava.clientId).toBe("12345");
  });

  test("rejected, then retried with the previous ID as default: success", async () => {
    const r = await setup({ statuses: [401, 200], answers: ["", "12345", "wrong-secret", "", "", SECRET] });
    expect(r.code).toBe(0);
    expect(r.output).toContain("Strava rejected the Client ID or Client Secret.");
    expect(r.transcript).toContain("Enter them again? ");
    expect(r.transcript).toContain("Client ID [12345]: ");
    expect(r.fetch).toHaveBeenCalledTimes(2);
    expect(loadConfig({ file: r.file, env: {} }).strava).toMatchObject({ clientId: "12345", clientSecret: SECRET });
    expect(r.screen).not.toMatch(/SECRET-|wrong-secret/);
  });

  test("rejected, then gave up: exits non-zero, config unchanged", async () => {
    const config = 'units = "imperial"\n';
    const r = await setup({ config, statuses: [400], answers: ["", "12345", SECRET, "n"] });
    expect(r.code).toBe(1);
    expect(r.output).toContain("Nothing was saved.");
    expect(fileText(r.file)).toBe(config);
    expect(r.saveAthlete).not.toHaveBeenCalled();
  });

  test("timeout, then save anyway: saved, exits non-zero", async () => {
    const r = await setup({ approve: false, timeoutMs: 50, answers: ["", "12345", SECRET, "y"] });
    expect(r.code).toBe(1);
    expect(r.output).toContain("Timed out");
    expect(r.transcript.at(-1)).toMatch(/Save the Client ID and Client Secret anyway\? y/);
    expect(loadConfig({ file: r.file, env: {} }).strava).toMatchObject({ clientId: "12345", clientSecret: SECRET });
    expect(r.screen).not.toMatch(/SECRET-/);
  });

  test("timeout, then don't save: nothing written", async () => {
    const r = await setup({ approve: false, timeoutMs: 50, answers: ["", "12345", SECRET, ""] });
    expect(r.code).toBe(1);
    expect(existsSync(r.file)).toBe(false);
    expect(r.tokenStore.read()).toBeUndefined();
  });

  test("unsupported layout: signed in, manual snippet with a placeholder, non-zero", async () => {
    const config = 'strava = { redirect_port = 9000 }\n';
    const r = await setup({ config, answers: ["", "12345", SECRET] });
    expect(r.code).toBe(1);
    expect(fileText(r.file)).toBe(config);
    expect(r.output).toContain('client_id = "12345"');
    expect(r.output).toContain("<your-client-secret>");
    expect(r.output).toContain("Signed in as Ada Lovelace.");
    expect(r.screen).not.toMatch(/SECRET-/);
  });

  test("a closed stdin at a prompt aborts with nothing written", async () => {
    const dir = tmpDir();
    const file = path.join(dir, "config.toml");
    const err = await runSetup({
      config: loadConfig({ file, env: {} }),
      env: {},
      tokenStore: new TokenStore(path.join(dir, "tokens.json")),
      openBrowser: async () => undefined,
      prompter: {
        ask: async (q) => (q.startsWith("Client ID") ? "12345" : ""),
        askSecret: async () => Promise.reject(new PromptAborted()),
        confirm: async () => true,
      },
      print: () => undefined,
      saveAthlete: () => undefined,
    }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(PromptAborted);
    expect((err as PromptAborted).exitCode).toBe(130);
    expect(existsSync(file)).toBe(false);
  });
});
