import { existsSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { ensureDirs, resolvePaths } from "../src/paths.js";
import { tmpDir } from "./helpers/tmp.js";

describe("resolvePaths", () => {
  test("defaults under the home directory", () => {
    const p = resolvePaths({ env: {}, home: "/home/u" });
    expect(p.configFile).toBe("/home/u/.config/strava-tui/config.toml");
    expect(p.tokensFile).toBe("/home/u/.config/strava-tui/tokens.json");
    expect(p.dataDir).toBe("/home/u/.local/share/strava-tui");
    expect(p.dbFile).toBe("/home/u/.local/share/strava-tui/strava.db");
  });

  test("honours XDG overrides", () => {
    const p = resolvePaths({ env: { XDG_CONFIG_HOME: "/tmp/cfg", XDG_DATA_HOME: "/tmp/data" }, home: "/home/u" });
    expect(p.configFile).toBe("/tmp/cfg/strava-tui/config.toml");
    expect(p.dataDir).toBe("/tmp/data/strava-tui");
  });

  test("treats empty XDG values as unset", () => {
    const p = resolvePaths({ env: { XDG_CONFIG_HOME: "", XDG_DATA_HOME: " " }, home: "/home/u" });
    expect(p.configDir).toBe("/home/u/.config/strava-tui");
    expect(p.dataDir).toBe("/home/u/.local/share/strava-tui");
  });
});

describe("ensureDirs", () => {
  test("creates both directories with mode 0700", () => {
    const home = tmpDir();
    const p = resolvePaths({ env: {}, home });
    ensureDirs(p);
    for (const dir of [p.configDir, p.dataDir]) {
      expect(existsSync(dir)).toBe(true);
      expect(statSync(dir).mode & 0o777).toBe(0o700);
    }
    expect(p.configDir.startsWith(path.join(home, ".config"))).toBe(true);
  });
});
