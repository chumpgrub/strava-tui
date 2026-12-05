import { describe, expect, test } from "vitest";
import { main, USAGE, version } from "../src/main.js";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { loadConfig } from "../src/config.js";
import type { Prompter } from "../src/prompter.js";
import { fakeFetch } from "./helpers/fakeFetch.js";
import { NOW, signedInTokens, tmpHome } from "./helpers/services.js";
import { fakeBrowser, scriptedPrompter, tokenEndpoint } from "./helpers/setup.js";

async function run(
  argv: string[],
  opts: {
    home?: string;
    env?: Record<string, string>;
    tty?: boolean;
    prompter?: Prompter;
    fetch?: typeof fetch;
    openBrowser?: (url: string) => Promise<unknown>;
  } = {},
) {
  let stdout = "";
  let stderr = "";
  const f =
    opts.fetch ??
    fakeFetch(() => {
      throw new Error("unexpected fetch");
    });
  const unexpectedPrompt = () => Promise.reject(new Error("unexpected prompt"));
  const code = await main(
    argv,
    { stdout: (s) => (stdout += s), stderr: (s) => (stderr += s), isTTY: opts.tty ?? false, stdinIsTTY: opts.tty ?? false },
    {
      env: opts.env ?? {},
      home: opts.home ?? tmpHome(),
      fetch: f,
      clock: () => NOW,
      sleep: async () => undefined,
      openBrowser: opts.openBrowser ?? (async () => undefined),
      prompter: opts.prompter ?? { ask: unexpectedPrompt, askSecret: unexpectedPrompt, confirm: unexpectedPrompt },
    },
  );
  return { code, stdout, stderr, fetch: f };
}

const configFile = (home: string) => path.join(home, ".config", "strava-tui", "config.toml");

describe("cli", () => {
  test("--help prints usage listing every command", async () => {
    const r = await run(["--help"]);
    expect(r.code).toBe(0);
    for (const c of ["setup", "auth", "auth status", "logout", "--version"]) expect(r.stdout).toContain(c);
  });

  test("--version and -v print the package version", async () => {
    expect((await run(["--version"])).stdout.trim()).toBe(version());
    expect((await run(["-v"])).stdout.trim()).toMatch(/^\d+\.\d+\.\d+/);
  });

  test("unknown subcommand prints usage to stderr and exits 2", async () => {
    const r = await run(["frobnicate"]);
    expect(r.code).toBe(2);
    expect(r.stderr).toContain(USAGE);
    expect(r.stdout).toBe("");
  });

  test("unknown flag exits 2", async () => {
    expect((await run(["--nope"])).code).toBe(2);
  });

  test("auth status when signed out exits 1", async () => {
    const r = await run(["auth", "status"]);
    expect(r.code).toBe(1);
    expect(r.stdout).toMatch(/Not signed in/);
  });

  test("auth status when signed in shows id, scopes and expiry, without secrets", async () => {
    const home = tmpHome({
      config: '[strava]\nclient_id = "123"\nclient_secret = "SECRET-CLIENT-SECRET"\n',
      tokens: signedInTokens(),
    });
    const r = await run(["auth", "status"], { home });
    expect(r.code).toBe(0);
    expect(r.stdout).toContain("Signed in");
    expect(r.stdout).toContain("42");
    expect(r.stdout).toContain("activity:read_all");
    expect(r.stdout).toContain("in 1h 0m");
    expect(r.stdout + r.stderr).not.toMatch(/SECRET-/);
    expect(r.fetch).not.toHaveBeenCalled();
  });

  test("auth without credentials and without a terminal points to setup, without prompting", async () => {
    const r = await run(["auth"]);
    expect(r.code).toBe(1);
    expect(r.stderr).toContain("strava-tui setup");
    expect(r.stderr).toContain("https://www.strava.com/settings/api");
    expect(r.stderr).toContain("localhost");
    expect(r.stderr).toContain("chmod 600");
  });

  test("auth without credentials in a terminal, setup declined: manual instructions, exit 1", async () => {
    const script = scriptedPrompter(["n"]);
    const r = await run(["auth"], { tty: true, prompter: script.prompter });
    expect(r.code).toBe(1);
    expect(script.transcript).toEqual(["Run setup now? n"]);
    expect(r.stdout).toContain("not configured");
    expect(r.stderr).toContain("https://www.strava.com/settings/api");
  });

  test("auth without credentials in a terminal, setup accepted: runs setup and signs in", async () => {
    const home = tmpHome();
    const browser = fakeBrowser();
    const script = scriptedPrompter(["", "", "12345", "SECRET-typed"]);
    const r = await run(["auth"], {
      home,
      tty: true,
      prompter: script.prompter,
      fetch: tokenEndpoint(200),
      openBrowser: browser.openBrowser,
    });
    expect(r.stderr).toBe("");
    expect(r.code).toBe(0);
    expect(script.transcript[0]).toBe("Run setup now? ");
    expect(r.stdout).toContain("Authorization Callback Domain");
    expect(r.stdout).toContain("Signed in as Ada Lovelace.");
    expect(r.stdout).not.toContain("SECRET-");
    expect(loadConfig({ file: configFile(home), env: {} }).strava).toMatchObject({ clientId: "12345", clientSecret: "SECRET-typed" });
  }, 15_000);

  test("setup without a terminal refuses with the manual instructions and writes nothing", async () => {
    const home = tmpHome();
    const r = await run(["setup"], { home });
    expect(r.code).toBe(1);
    expect(r.stderr).toContain("interactive terminal");
    expect(r.stderr).toContain("config.toml");
    expect(r.stderr).toContain("STRAVA_CLIENT_ID");
    expect(r.stdout).toBe("");
    expect(existsSync(configFile(home))).toBe(false);
  });

  test("setup with stdout a terminal but stdin piped refuses", async () => {
    let stderr = "";
    const code = await main(
      ["setup"],
      { stdout: () => undefined, stderr: (s) => (stderr += s), isTTY: true, stdinIsTTY: false },
      { env: {}, home: tmpHome(), clock: () => NOW },
    );
    expect(code).toBe(1);
    expect(stderr).toContain("interactive terminal");
  });

  test("setup when already configured, declined: exit 0, file unchanged", async () => {
    const config = '[strava]\nclient_id = "12345"\nclient_secret = "old"\n';
    const home = tmpHome({ config });
    const r = await run(["setup"], { home, tty: true, prompter: scriptedPrompter([""]).prompter });
    expect(r.code).toBe(0);
    expect(r.stdout).toContain("Client ID 12345");
    expect(readFileSync(configFile(home), "utf8")).toBe(config);
  });

  test("logout without credentials skips the revoke and links to Strava's apps page", async () => {
    const home = tmpHome({ tokens: signedInTokens() });
    const r = await run(["logout"], { home });
    expect(r.code).toBe(0);
    expect(r.fetch).not.toHaveBeenCalled();
    expect(r.stdout).toContain("https://www.strava.com/settings/apps");
  });

  test("expected errors have no stack trace; debug mode adds it", async () => {
    const home = tmpHome({ config: 'units = "furlongs"\n' });
    const plain = await run(["auth", "status"], { home });
    expect(plain.code).toBe(1);
    expect(plain.stderr).toContain("units");
    expect(plain.stderr).not.toMatch(/\n\s+at /);
    const debug = await run(["auth", "status"], { home, env: { STRAVA_TUI_DEBUG: "1" } });
    expect(debug.stderr).toMatch(/\n\s+at /);
  });

  test("tui without a terminal fails cleanly", async () => {
    const r = await run([]);
    expect(r.code).toBe(1);
    expect(r.stderr).toContain("interactive terminal");
  });
});
