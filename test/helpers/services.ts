import { writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { TokenStore, type StoredTokens } from "../../src/auth/tokenStore.js";
import { createServices, type ServiceDeps } from "../../src/services.js";
import { tmpDir } from "./tmp.js";

export const NOW = new Date("2026-11-28T12:00:00Z");

export function signedInTokens(over: Partial<StoredTokens> = {}): StoredTokens {
  return {
    accessToken: "SECRET-ACCESS-TOKEN",
    refreshToken: "SECRET-REFRESH-TOKEN",
    expiresAt: NOW.getTime() / 1000 + 3600,
    scopes: ["read", "activity:read_all", "profile:read_all"],
    athleteId: 42,
    ...over,
  };
}

/** A temp home with optional config.toml and tokens. */
export function tmpHome(opts: { config?: string; tokens?: StoredTokens } = {}): string {
  const home = tmpDir();
  const cfgDir = path.join(home, ".config", "strava-tui");
  mkdirSync(cfgDir, { recursive: true, mode: 0o700 });
  if (opts.config !== undefined) writeFileSync(path.join(cfgDir, "config.toml"), opts.config);
  if (opts.tokens) new TokenStore(path.join(cfgDir, "tokens.json")).write(opts.tokens);
  return home;
}

export function testServices(home: string, deps: ServiceDeps = {}) {
  return createServices({ env: {}, home, clock: () => NOW, sleep: async () => undefined, ...deps });
}
