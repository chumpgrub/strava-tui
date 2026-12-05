import { chmodSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { parseConfig } from "./config.js";

const TABLE_HEADER = /^\s*\[/;
const STRAVA_HEADER = /^\s*\[\s*strava\s*\]\s*(#.*)?$/;
const keyLine = (key: string) => new RegExp(`^\\s*${key}\\s*=`);

/** A TOML basic string: escapes backslash, double quote and control characters. */
export function tomlString(value: string): string {
  const named: Record<string, string> = { "\b": "\\b", "\t": "\\t", "\n": "\\n", "\f": "\\f", "\r": "\\r" };
  const body = value.replace(/[\\"\u0000-\u001f\u007f]/g, (c) => {
    if (c === "\\" || c === '"') return `\\${c}`;
    return named[c] ?? `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`;
  });
  return `"${body}"`;
}

/** Text with only the `[strava]` credential lines changed, before verification. */
function editLines(text: string, clientId: string, secret: string): string {
  const assignments = {
    client_id: `client_id = ${tomlString(clientId)}`,
    client_secret: `client_secret = ${tomlString(secret)}`,
  };
  const lines = text.split("\n");
  const header = lines.findIndex((l) => STRAVA_HEADER.test(l.replace(/\r$/, "")));

  if (header === -1) {
    let out = text;
    if (out !== "" && !out.endsWith("\n")) out += "\n";
    if (out.trim() !== "") out += "\n";
    return `${out}[strava]\n${assignments.client_id}\n${assignments.client_secret}\n`;
  }

  let end = lines.findIndex((l, i) => i > header && TABLE_HEADER.test(l));
  if (end === -1) end = lines.length;
  const missing: string[] = [];
  for (const key of ["client_id", "client_secret"] as const) {
    const i = lines.findIndex((l, j) => j > header && j < end && keyLine(key).test(l));
    if (i === -1) missing.push(assignments[key]);
    else lines[i] = assignments[key] + (lines[i]!.endsWith("\r") ? "\r" : "");
  }
  lines.splice(header + 1, 0, ...missing);
  return lines.join("\n");
}

/**
 * Set `strava.client_id` and `strava.client_secret` in config.toml's text,
 * keeping every other line. Returns undefined when the result wouldn't read
 * back with exactly these credentials (a layout the line edit can't handle,
 * such as an inline table or dotted keys).
 */
export function setStravaCredentials(text: string, clientId: string, secret: string): string | undefined {
  const next = editLines(text, clientId, secret);
  try {
    const parsed = parseConfig(next, { file: "config.toml", env: {}, home: "/" });
    if (parsed.strava.clientId !== clientId || parsed.strava.clientSecret !== secret) return undefined;
  } catch {
    return undefined;
  }
  return next;
}

export const SECRET_PLACEHOLDER = "<your-client-secret>";

/** The `[strava]` lines to add by hand, with a placeholder instead of the secret. */
export function manualSnippet(clientId: string): string {
  return ["[strava]", `client_id = ${tomlString(clientId)}`, `client_secret = "${SECRET_PLACEHOLDER}"`].join("\n");
}

export type SaveResult =
  | { ok: true }
  /** Nothing was written; `snippet` holds the lines to add by hand. */
  | { ok: false; reason: string; snippet: string };

/**
 * Save the credentials to config.toml: atomic write (temp file + rename),
 * mode 0600. A missing file is created. Disk errors are thrown.
 */
export function saveCredentials(file: string, clientId: string, secret: string): SaveResult {
  let text = "";
  try {
    text = readFileSync(file, "utf8");
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err;
  }
  const next = setStravaCredentials(text, clientId, secret);
  if (next === undefined) {
    return {
      ok: false,
      reason: `${file} sets the Strava credentials in a form setup can't edit safely, so it was left unchanged.`,
      snippet: manualSnippet(clientId),
    };
  }
  const tmp = `${file}.tmp`;
  writeFileSync(tmp, next, { mode: 0o600 });
  chmodSync(tmp, 0o600);
  renameSync(tmp, file);
  return { ok: true };
}
