import { chmodSync, existsSync, mkdirSync } from "node:fs";
import os from "node:os";
import path from "node:path";

export type Env = Record<string, string | undefined>;

export interface Paths {
  configDir: string;
  dataDir: string;
  configFile: string;
  tokensFile: string;
  dbFile: string;
}

const APP_DIR = "strava-tui";

function xdg(env: Env, name: string, fallback: string): string {
  const value = env[name];
  return value && value.trim() !== "" ? value : fallback;
}

export function resolvePaths(opts: { env?: Env; home?: string } = {}): Paths {
  const env = opts.env ?? process.env;
  const home = opts.home ?? os.homedir();
  const configDir = path.join(xdg(env, "XDG_CONFIG_HOME", path.join(home, ".config")), APP_DIR);
  const dataDir = path.join(xdg(env, "XDG_DATA_HOME", path.join(home, ".local", "share")), APP_DIR);
  return {
    configDir,
    dataDir,
    configFile: path.join(configDir, "config.toml"),
    tokensFile: path.join(configDir, "tokens.json"),
    dbFile: path.join(dataDir, "strava.db"),
  };
}

/** Create the config and data directories (mode 0700) if they don't exist. */
export function ensureDirs(paths: Paths): void {
  for (const dir of [paths.configDir, paths.dataDir]) {
    if (!existsSync(dir)) {
      mkdirSync(dir, { recursive: true, mode: 0o700 });
      chmodSync(dir, 0o700); // mkdir's mode is filtered by umask
    }
  }
}
