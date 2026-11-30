import { writeFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { DEFAULT_REDIRECT_PORT, loadConfig } from "../src/config.js";
import { ConfigError } from "../src/errors.js";
import { tmpDir } from "./helpers/tmp.js";

function withFile(contents: string): string {
  const file = path.join(tmpDir(), "config.toml");
  writeFileSync(file, contents);
  return file;
}

function loadError(file: string, env = {}): ConfigError {
  try {
    loadConfig({ file, env });
  } catch (err) {
    expect(err).toBeInstanceOf(ConfigError);
    return err as ConfigError;
  }
  throw new Error("expected loadConfig to throw");
}

describe("loadConfig", () => {
  test("missing file gives defaults", () => {
    const c = loadConfig({ file: path.join(tmpDir(), "config.toml"), env: {} });
    expect(c.units).toBe("metric");
    expect(c.strava.redirectPort).toBe(DEFAULT_REDIRECT_PORT);
    expect(c.strava.clientId).toBeUndefined();
    expect(c.strava.clientSecret).toBeUndefined();
    expect(c.sync.intervalMinutes).toBe(15);
    expect(c.ftp).toBeUndefined();
  });

  test("ftp: 255 accepted, 20 and non-integers rejected", () => {
    expect(loadConfig({ file: withFile("ftp = 255\n"), env: {} }).ftp).toBe(255);
    for (const bad of ["ftp = 20\n", "ftp = 1001\n", "ftp = 250.5\n", 'ftp = "250"\n']) {
      const file = withFile(bad);
      const err = loadError(file);
      expect(err.key).toBe("ftp");
      expect(err.message).toContain(file);
      expect(err.message).toContain("50 to 1000");
    }
  });

  test("lthr and max_hr: applied, absent by default", () => {
    const c = loadConfig({ file: withFile("ftp = 255\nlthr = 168\nmax_hr = 188\n"), env: {} });
    expect(c).toMatchObject({ ftp: 255, lthr: 168, maxHr: 188 });
    const d = loadConfig({ file: path.join(tmpDir(), "config.toml"), env: {} });
    expect(d.lthr).toBeUndefined();
    expect(d.maxHr).toBeUndefined();
  });

  test("lthr: out of range and non-integers rejected", () => {
    for (const bad of ["lthr = 60\n", "lthr = 221\n", "lthr = 170.5\n", 'lthr = "170"\n']) {
      const file = withFile(bad);
      const err = loadError(file);
      expect(err.key).toBe("lthr");
      expect(err.message).toContain(file);
      expect(err.message).toContain("100 to 220");
    }
  });

  test("max_hr: out of range and non-integers rejected", () => {
    for (const bad of ['max_hr = "high"\n', "max_hr = 119\n", "max_hr = 231\n", "max_hr = 190.5\n"]) {
      const file = withFile(bad);
      const err = loadError(file);
      expect(err.key).toBe("max_hr");
      expect(err.message).toContain(file);
      expect(err.message).toContain("120 to 230");
    }
  });

  test("sync.interval_minutes: 30 and 0 accepted, 2 rejected", () => {
    expect(loadConfig({ file: withFile("[sync]\ninterval_minutes = 30\n"), env: {} }).sync.intervalMinutes).toBe(30);
    expect(loadConfig({ file: withFile("[sync]\ninterval_minutes = 0\n"), env: {} }).sync.intervalMinutes).toBe(0);
    const file = withFile("[sync]\ninterval_minutes = 2\n");
    const err = loadError(file);
    expect(err.key).toBe("sync.interval_minutes");
    expect(err.message).toContain(file);
    expect(err.message).toContain("0 (off), or an integer from 5 to 1440");
  });

  test("applies values from the file", () => {
    const file = withFile(
      'units = "imperial"\n[strava]\nclient_id = 12345\nclient_secret = "s3cret"\nredirect_port = 9000\n',
    );
    const c = loadConfig({ file, env: {} });
    expect(c.units).toBe("imperial");
    expect(c.strava).toEqual({ clientId: "12345", clientSecret: "s3cret", redirectPort: 9000 });
  });

  test("environment overrides the file", () => {
    const file = withFile('[strava]\nclient_id = "111"\nclient_secret = "file-secret"\n');
    const c = loadConfig({ file, env: { STRAVA_CLIENT_ID: "222", STRAVA_CLIENT_SECRET: "env-secret" } });
    expect(c.strava.clientId).toBe("222");
    expect(c.strava.clientSecret).toBe("env-secret");
  });

  test("invalid units names key, path and allowed values", () => {
    const file = withFile('units = "furlongs"\n');
    const err = loadError(file);
    expect(err.key).toBe("units");
    expect(err.message).toContain(file);
    expect(err.message).toContain('"metric"');
    expect(err.message).toContain('"imperial"');
  });

  test("invalid redirect port", () => {
    const err = loadError(withFile("[strava]\nredirect_port = 70000\n"));
    expect(err.key).toBe("strava.redirect_port");
  });

  test("malformed TOML reports the line", () => {
    const file = withFile('units = "metric"\n[strava]\nclient_id = = 3\n');
    const err = loadError(file);
    expect(err.line).toBe(3);
    expect(err.message).toContain(file);
    expect(err.message).toContain("line 3");
  });

  test("secrets never appear in error messages", () => {
    const secret = "do-not-leak-0123456789";
    const parseErr = loadError(withFile(`[strava]\nclient_secret = "${secret}" oops\n`));
    expect(parseErr.message).not.toContain(secret);
    const typeErr = loadError(withFile(`units = "${secret}"\n[strava]\nclient_secret = "${secret}"\n`));
    expect(typeErr.message).not.toContain(secret);
  });
});

describe("export.directory", () => {
  test("~/rides/gpx expands against home", () => {
    const c = loadConfig({ file: withFile('[export]\ndirectory = "~/rides/gpx"\n'), env: {}, home: "/home/ada" });
    expect(c.export.directory).toBe("/home/ada/rides/gpx");
  });

  test("absolute paths are normalised; bare ~ is home", () => {
    expect(loadConfig({ file: withFile('[export]\ndirectory = "/srv/gpx/"\n'), env: {}, home: "/home/ada" }).export.directory).toBe("/srv/gpx");
    expect(loadConfig({ file: withFile('[export]\ndirectory = "~"\n'), env: {}, home: "/home/ada" }).export.directory).toBe("/home/ada");
  });

  test("defaults to ~/Downloads", () => {
    const c = loadConfig({ file: path.join(tmpDir(), "config.toml"), env: {}, home: "/home/ada" });
    expect(c.export.directory).toBe("/home/ada/Downloads");
  });

  test("relative path and non-strings rejected", () => {
    for (const bad of ['[export]\ndirectory = "gpx"\n', "[export]\ndirectory = 5\n", '[export]\ndirectory = ""\n']) {
      const file = withFile(bad);
      const err = loadError(file);
      expect(err.key).toBe("export.directory");
      expect(err.message).toContain(file);
      expect(err.message).toContain('absolute path or one starting with "~"');
    }
  });
});
