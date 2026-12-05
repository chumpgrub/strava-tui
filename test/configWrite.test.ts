import { existsSync, readdirSync, readFileSync, statSync, writeFileSync, chmodSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { loadConfig } from "../src/config.js";
import { saveCredentials, setStravaCredentials, tomlString } from "../src/configWrite.js";
import { tmpDir } from "./helpers/tmp.js";

const count = (text: string, re: RegExp) => text.split("\n").filter((l) => re.test(l)).length;

function file(contents?: string, mode = 0o600): string {
  const f = path.join(tmpDir(), "config.toml");
  if (contents !== undefined) {
    writeFileSync(f, contents);
    chmodSync(f, mode);
  }
  return f;
}

describe("setStravaCredentials", () => {
  test("empty text gets a [strava] table", () => {
    expect(setStravaCredentials("", "12345", "abc")).toBe('[strava]\nclient_id = "12345"\nclient_secret = "abc"\n');
  });

  test("keeps other settings and comments", () => {
    const before = '# my settings\nunits = "imperial"\n\n[strava]\n# port for the callback\nredirect_port = 9000\n';
    const after = setStravaCredentials(before, "12345", "abc")!;
    for (const line of before.split("\n")) expect(after).toContain(line);
    const c = loadConfig({ file: file(after), env: {} });
    expect(c).toMatchObject({ units: "imperial", strava: { clientId: "12345", clientSecret: "abc", redirectPort: 9000 } });
  });

  test("replaces existing keys, leaving exactly one of each", () => {
    const before = '[strava]\nclient_id = "111"   # old\nclient_secret = "old-secret"\nredirect_port = 9000\n';
    const after = setStravaCredentials(before, "222", "new-secret")!;
    expect(count(after, /^\s*client_id\s*=/)).toBe(1);
    expect(count(after, /^\s*client_secret\s*=/)).toBe(1);
    expect(after).toContain('client_id = "222"');
    expect(after).not.toContain("old-secret");
    expect(after).toContain("redirect_port = 9000");
  });

  test("inserts a missing key under the existing header", () => {
    const after = setStravaCredentials('[strava]\nclient_id = 111\n\n[sync]\ninterval_minutes = 30\n', "222", "s")!;
    expect(loadConfig({ file: file(after), env: {} })).toMatchObject({
      strava: { clientId: "222", clientSecret: "s" },
      sync: { intervalMinutes: 30 },
    });
  });

  test("[strava] table is appended after other tables", () => {
    const after = setStravaCredentials('units = "metric"\n\n[sync]\ninterval_minutes = 30', "1", "s")!;
    expect(after).toBe('units = "metric"\n\n[sync]\ninterval_minutes = 30\n\n[strava]\nclient_id = "1"\nclient_secret = "s"\n');
    expect(loadConfig({ file: file(after), env: {} }).sync.intervalMinutes).toBe(30);
  });

  test('secret containing " and \\ round-trips', () => {
    const secret = 'a"b\\c\td';
    expect(tomlString(secret)).toBe('"a\\"b\\\\c\\td"');
    const after = setStravaCredentials("", "1", secret)!;
    expect(loadConfig({ file: file(after), env: {} }).strava.clientSecret).toBe(secret);
  });

  test.each([
    ["inline table", 'strava = { client_id = "111" }\n'],
    ["top-level dotted keys", 'strava.client_id = "111"\n'],
    ["quoted key", '[strava]\n"client_id" = "111"\n'],
  ])("%s is rejected", (_name, text) => {
    expect(setStravaCredentials(text, "222", "s")).toBeUndefined();
  });
});

describe("saveCredentials", () => {
  test("creates a missing file with mode 0600", () => {
    const f = file();
    expect(saveCredentials(f, "12345", "abc")).toEqual({ ok: true });
    expect(statSync(f).mode & 0o777).toBe(0o600);
    expect(loadConfig({ file: f, env: {} }).strava).toMatchObject({ clientId: "12345", clientSecret: "abc" });
    expect(readdirSync(path.dirname(f))).toEqual(["config.toml"]);
  });

  test("tightens a 0644 file to 0600", () => {
    const f = file('units = "imperial"\n', 0o644);
    expect(saveCredentials(f, "1", "s").ok).toBe(true);
    expect(statSync(f).mode & 0o777).toBe(0o600);
    expect(readFileSync(f, "utf8")).toContain('units = "imperial"');
  });

  test.each([
    ["inline table", 'strava = { client_id = "111" }\n'],
    ["dotted keys", 'strava.client_id = "111"\nstrava.client_secret = "old"\n'],
  ])("%s leaves the file unchanged and returns a manual snippet", (_name, text) => {
    const f = file(text, 0o644);
    const r = saveCredentials(f, "222", "TOP-SECRET");
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.snippet).toContain('client_id = "222"');
    expect(r.snippet).toContain("client_secret");
    expect(r.snippet + r.reason).not.toContain("TOP-SECRET");
    expect(readFileSync(f, "utf8")).toBe(text);
    expect(statSync(f).mode & 0o777).toBe(0o644);
    expect(existsSync(`${f}.tmp`)).toBe(false);
  });
});
