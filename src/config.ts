import { readFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { parse, TomlError } from "smol-toml";
import { ConfigError } from "./errors.js";
import type { Env } from "./paths.js";

export type Units = "metric" | "imperial";

export interface Config {
  /** Path of the config file (whether or not it exists). */
  path: string;
  strava: {
    clientId?: string;
    clientSecret?: string;
    redirectPort: number;
  };
  units: Units;
  sync: {
    /** Minutes between background syncs in the TUI; 0 turns the timer off. */
    intervalMinutes: number;
  };
  /** FTP override in watts; when unset, Strava's FTP is used. */
  ftp?: number;
  /** Lactate threshold heart rate override in bpm; when unset, it is estimated. */
  lthr?: number;
  /** Maximum heart rate in bpm, used to estimate LTHR when nothing better is known. */
  maxHr?: number;
  export: {
    /** Absolute directory GPX exports are written to. */
    directory: string;
  };
}

export const DEFAULT_REDIRECT_PORT = 8723;
export const DEFAULT_SYNC_INTERVAL_MINUTES = 15;
const UNITS: readonly Units[] = ["metric", "imperial"];

type Table = Record<string, unknown>;

function isTable(v: unknown): v is Table {
  return typeof v === "object" && v !== null && !Array.isArray(v) && !(v instanceof Date);
}

function isInteger(v: unknown): v is number | bigint {
  return (typeof v === "number" && Number.isInteger(v)) || typeof v === "bigint";
}

function readText(file: string): string | undefined {
  try {
    return readFileSync(file, "utf8");
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw new ConfigError(`Could not read config file ${file}: ${(err as Error).message}`, {
      path: file,
      cause: err,
    });
  }
}

function parseToml(file: string, text: string): Table {
  try {
    return parse(text) as Table;
  } catch (err) {
    if (err instanceof TomlError) {
      // Only the first line of the message: the rest quotes source lines,
      // which could contain the client secret.
      const reason = err.message.split("\n")[0]?.replace(/^Invalid TOML document:\s*/, "");
      throw new ConfigError(
        `Could not parse config file ${file}: line ${err.line}, column ${err.column}: ${reason}`,
        { path: file, line: err.line, cause: err },
      );
    }
    throw err;
  }
}

function invalid(file: string, key: string, expected: string): ConfigError {
  return new ConfigError(`Invalid value for "${key}" in ${file}: expected ${expected}.`, {
    path: file,
    key,
  });
}

/** Expand a leading `~` against `home` and make the path absolute; undefined when it's relative. */
function expandDir(value: string, home: string): string | undefined {
  if (value === "~") return path.resolve(home);
  if (value.startsWith("~/")) return path.resolve(home, value.slice(2));
  if (path.isAbsolute(value)) return path.resolve(value);
  return undefined;
}

/** Load config.toml (optional) and apply environment overrides. */
export function loadConfig(opts: { file: string; env?: Env; home?: string }): Config {
  return parseConfig(readText(opts.file), opts);
}

/**
 * Build the config from config.toml's text (undefined when the file doesn't
 * exist) and apply environment overrides. `file` is only used in messages.
 */
export function parseConfig(text: string | undefined, opts: { file: string; env?: Env; home?: string }): Config {
  const { file } = opts;
  const env = opts.env ?? process.env;
  const home = opts.home ?? os.homedir();
  const doc: Table = text === undefined ? {} : parseToml(file, text);

  const config: Config = {
    path: file,
    strava: { redirectPort: DEFAULT_REDIRECT_PORT },
    units: "metric",
    sync: { intervalMinutes: DEFAULT_SYNC_INTERVAL_MINUTES },
    export: { directory: path.join(home, "Downloads") },
  };

  if (doc.strava !== undefined) {
    if (!isTable(doc.strava)) throw invalid(file, "strava", "a table ([strava])");
    const s = doc.strava;

    if (s.client_id !== undefined) {
      if (typeof s.client_id === "string" && s.client_id.trim() !== "") {
        config.strava.clientId = s.client_id.trim();
      } else if (isInteger(s.client_id)) {
        config.strava.clientId = String(s.client_id);
      } else {
        throw invalid(file, "strava.client_id", "a non-empty string or integer");
      }
    }

    if (s.client_secret !== undefined) {
      if (typeof s.client_secret !== "string" || s.client_secret.trim() === "") {
        throw invalid(file, "strava.client_secret", "a non-empty string");
      }
      config.strava.clientSecret = s.client_secret.trim();
    }

    if (s.redirect_port !== undefined) {
      const port = Number(s.redirect_port);
      if (!isInteger(s.redirect_port) || port < 1 || port > 65535) {
        throw invalid(file, "strava.redirect_port", "an integer between 1 and 65535");
      }
      config.strava.redirectPort = port;
    }
  }

  if (doc.units !== undefined) {
    if (typeof doc.units !== "string" || !UNITS.includes(doc.units as Units)) {
      throw invalid(file, "units", `one of ${UNITS.map((u) => `"${u}"`).join(", ")}`);
    }
    config.units = doc.units as Units;
  }

  if (doc.sync !== undefined) {
    if (!isTable(doc.sync)) throw invalid(file, "sync", "a table ([sync])");
    const v = doc.sync.interval_minutes;
    if (v !== undefined) {
      const n = Number(v);
      if (!isInteger(v) || !(n === 0 || (n >= 5 && n <= 1440))) {
        throw invalid(file, "sync.interval_minutes", "0 (off), or an integer from 5 to 1440");
      }
      config.sync.intervalMinutes = n;
    }
  }

  const intKey = (key: string, min: number, max: number, unit: string): number | undefined => {
    const v = doc[key];
    if (v === undefined) return undefined;
    const n = Number(v);
    if (!isInteger(v) || n < min || n > max) throw invalid(file, key, `an integer from ${min} to ${max} (${unit})`);
    return n;
  };
  const ftp = intKey("ftp", 50, 1000, "watts");
  if (ftp !== undefined) config.ftp = ftp;
  const lthr = intKey("lthr", 100, 220, "bpm");
  if (lthr !== undefined) config.lthr = lthr;
  const maxHr = intKey("max_hr", 120, 230, "bpm");
  if (maxHr !== undefined) config.maxHr = maxHr;

  if (doc.export !== undefined) {
    if (!isTable(doc.export)) throw invalid(file, "export", "a table ([export])");
    const v = doc.export.directory;
    if (v !== undefined) {
      const expected = 'a non-empty string with an absolute path or one starting with "~"';
      if (typeof v !== "string" || v.trim() === "") throw invalid(file, "export.directory", expected);
      const dir = expandDir(v.trim(), home);
      if (dir === undefined) throw invalid(file, "export.directory", expected);
      config.export.directory = dir;
    }
  }

  const envId = env.STRAVA_CLIENT_ID?.trim();
  const envSecret = env.STRAVA_CLIENT_SECRET?.trim();
  if (envId) config.strava.clientId = envId;
  if (envSecret) config.strava.clientSecret = envSecret;

  return config;
}
