import { describe, expect, test } from "vitest";
import { main, USAGE, version } from "../src/main.js";
import { fakeFetch } from "./helpers/fakeFetch.js";
import { NOW, signedInTokens, tmpHome } from "./helpers/services.js";

async function run(argv: string[], opts: { home?: string; env?: Record<string, string> } = {}) {
  let stdout = "";
  let stderr = "";
  const f = fakeFetch(() => {
    throw new Error("unexpected fetch");
  });
  const code = await main(
    argv,
    { stdout: (s) => (stdout += s), stderr: (s) => (stderr += s), isTTY: false },
    { env: opts.env ?? {}, home: opts.home ?? tmpHome(), fetch: f, clock: () => NOW, sleep: async () => undefined },
  );
  return { code, stdout, stderr, fetch: f };
}

describe("cli", () => {
  test("--help prints usage listing every command", async () => {
    const r = await run(["--help"]);
    expect(r.code).toBe(0);
    for (const c of ["auth", "auth status", "logout", "--version"]) expect(r.stdout).toContain(c);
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

  test("auth without credentials explains setup", async () => {
    const r = await run(["auth"]);
    expect(r.code).toBe(1);
    expect(r.stderr).toContain("https://www.strava.com/settings/api");
    expect(r.stderr).toContain("chmod 600");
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
