import { randomBytes } from "node:crypto";
import type { Athlete, TokenResponse } from "../api/types.js";
import type { Config } from "../config.js";
import { AuthError } from "../errors.js";
import { AUTH_TIMEOUT_MS, type FetchFn, REQUIRED_SCOPES, STRAVA_OAUTH } from "./constants.js";
import { type ClientCredentials, requireCredentials } from "./credentials.js";
import { startCallbackServer } from "./oauthServer.js";
import type { TokenStore } from "./tokenStore.js";

export type OpenBrowser = (url: string) => Promise<unknown>;

export function authorizeUrl(opts: { clientId: string; port: number; state: string }): string {
  const u = new URL(STRAVA_OAUTH.authorize);
  u.search = new URLSearchParams({
    client_id: opts.clientId,
    redirect_uri: `http://localhost:${opts.port}/callback`,
    response_type: "code",
    approval_prompt: "auto",
    scope: REQUIRED_SCOPES.join(","),
    state: opts.state,
  }).toString();
  return u.toString();
}

async function exchangeCode(fetchFn: FetchFn, creds: ClientCredentials, code: string): Promise<TokenResponse> {
  let res: Response;
  try {
    res = await fetchFn(STRAVA_OAUTH.token, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: creds.clientId,
        client_secret: creds.clientSecret,
        code,
        grant_type: "authorization_code",
      }),
      signal: AbortSignal.timeout(30_000),
    });
  } catch (err) {
    throw new AuthError("Could not reach Strava to finish signing in. Check your network connection.", { cause: err });
  }
  if (res.status === 400 || res.status === 401) {
    throw new AuthError(
      `Strava rejected the client ID or client secret (HTTP ${res.status}). ` +
        "Run `strava-tui setup` to enter them again.",
      { reason: "invalid_client" },
    );
  }
  if (!res.ok) throw new AuthError(`Strava rejected the sign-in (HTTP ${res.status}).`);
  return (await res.json()) as TokenResponse;
}

export interface AuthFlowOptions {
  config: Config;
  /** Sign in with these instead of the configured credentials (setup passes what was just typed). */
  credentials?: ClientCredentials;
  tokenStore: TokenStore;
  fetch?: FetchFn;
  openBrowser: OpenBrowser;
  print: (line: string) => void;
  timeoutMs?: number;
  /** Override the port (tests use 0). */
  port?: number;
}

/** Run the full OAuth sign-in. Resolves with the signed-in athlete. */
export async function runAuthFlow(opts: AuthFlowOptions): Promise<Athlete> {
  const creds = opts.credentials ?? requireCredentials(opts.config);
  const fetchFn = opts.fetch ?? fetch;
  const state = randomBytes(16).toString("hex");
  const server = await startCallbackServer({
    port: opts.port ?? opts.config.strava.redirectPort,
    state,
    timeoutMs: opts.timeoutMs ?? AUTH_TIMEOUT_MS,
  });

  try {
    const url = authorizeUrl({ clientId: creds.clientId, port: server.port, state });
    opts.print("Opening Strava in your browser to sign in. If it doesn't open, visit:");
    opts.print("");
    opts.print(`  ${url}`);
    opts.print("");
    try {
      await opts.openBrowser(url);
    } catch {
      opts.print("(Couldn't open a browser automatically; open the link above manually.)");
    }
    opts.print("Waiting for you to approve access…");

    const cb = await server.result;
    try {
      const tokens = await exchangeCode(fetchFn, creds, cb.code);
      if (!tokens.athlete) throw new AuthError("Strava's response did not include the athlete.");
      opts.tokenStore.write({
        accessToken: tokens.access_token,
        refreshToken: tokens.refresh_token,
        expiresAt: tokens.expires_at,
        scopes: cb.scopes,
        athleteId: tokens.athlete.id,
      });
      cb.respond({ ok: true, title: "Signed in to strava-tui", message: "You can close this tab and return to the terminal." });
      return tokens.athlete;
    } catch (err) {
      cb.respond({ ok: false, title: "Sign-in failed", message: (err as Error).message });
      throw err;
    }
  } finally {
    await server.close();
  }
}

export interface LogoutResult {
  wasSignedIn: boolean;
  /** Whether Strava confirmed the token was revoked. */
  revoked: boolean;
  /** No revoke request was sent because no client credentials are configured. */
  skipped: boolean;
}

/**
 * Delete local tokens, then revoke the refresh token with Strava (best effort,
 * 5s timeout). Revoking the refresh token also revokes its access tokens.
 */
export async function logout(opts: {
  tokenStore: TokenStore;
  credentials?: ClientCredentials;
  fetch?: FetchFn;
}): Promise<LogoutResult> {
  const tokens = opts.tokenStore.read();
  const fileExisted = opts.tokenStore.delete();
  if (!tokens) return { wasSignedIn: fileExisted, revoked: false, skipped: false };
  const creds = opts.credentials;
  if (!creds) return { wasSignedIn: true, revoked: false, skipped: true };
  let revoked = false;
  try {
    const basic = Buffer.from(`${creds.clientId}:${creds.clientSecret}`).toString("base64");
    const res = await (opts.fetch ?? fetch)(STRAVA_OAUTH.revoke, {
      method: "POST",
      headers: {
        authorization: `Basic ${basic}`,
        "content-type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({ token: tokens.refreshToken }),
      signal: AbortSignal.timeout(5_000),
    });
    revoked = res.status === 200;
  } catch {
    revoked = false;
  }
  return { wasSignedIn: true, revoked, skipped: false };
}
