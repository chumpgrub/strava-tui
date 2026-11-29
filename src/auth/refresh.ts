import type { TokenResponse } from "../api/types.js";
import { StravaError } from "../api/errors.js";
import type { Clock } from "../api/rateLimit.js";
import { type FetchFn, REFRESH_MARGIN_S, STRAVA_OAUTH } from "./constants.js";
import type { ClientCredentials } from "./credentials.js";
import type { StoredTokens, TokenStore } from "./tokenStore.js";

export interface TokenManagerOptions {
  store: TokenStore;
  /** Resolved lazily: only needed when a refresh actually happens. */
  credentials: () => ClientCredentials;
  fetch?: FetchFn;
  clock?: Clock;
}

/**
 * Hands out valid access tokens, refreshing (single-flight) when the current
 * one expires within REFRESH_MARGIN_S.
 */
export class TokenManager {
  private inflight: Promise<StoredTokens> | null = null;
  private readonly fetch: FetchFn;
  private readonly clock: Clock;

  constructor(private readonly opts: TokenManagerOptions) {
    this.fetch = opts.fetch ?? fetch;
    this.clock = opts.clock ?? (() => new Date());
  }

  isSignedIn(): boolean {
    return this.opts.store.read() !== undefined;
  }

  async getValidAccessToken(): Promise<string> {
    const tokens = this.opts.store.read();
    if (!tokens) throw new StravaError("not_signed_in");
    const nowS = Math.floor(this.clock().getTime() / 1000);
    if (tokens.expiresAt - nowS > REFRESH_MARGIN_S) return tokens.accessToken;
    return (await this.refresh()).accessToken;
  }

  /** Refresh now, regardless of expiry (used after an unexpected 401). */
  async forceRefresh(): Promise<string> {
    return (await this.refresh()).accessToken;
  }

  private refresh(): Promise<StoredTokens> {
    this.inflight ??= this.doRefresh().finally(() => {
      this.inflight = null;
    });
    return this.inflight;
  }

  private async doRefresh(): Promise<StoredTokens> {
    const current = this.opts.store.read();
    if (!current) throw new StravaError("not_signed_in");
    const { clientId, clientSecret } = this.opts.credentials();

    let res: Response;
    try {
      res = await this.fetch(STRAVA_OAUTH.token, {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          client_id: clientId,
          client_secret: clientSecret,
          grant_type: "refresh_token",
          refresh_token: current.refreshToken,
        }),
        signal: AbortSignal.timeout(30_000),
      });
    } catch (err) {
      throw new StravaError("network", { cause: err });
    }

    if (res.status === 400 || res.status === 401) {
      // refresh token revoked or invalid: we are signed out
      this.opts.store.delete();
      throw new StravaError("not_signed_in", { status: res.status });
    }
    if (res.status >= 500) throw new StravaError("server_error", { status: res.status });
    if (!res.ok) throw new StravaError("client_error", { status: res.status });

    const body = (await res.json()) as TokenResponse;
    const next: StoredTokens = {
      ...current,
      accessToken: body.access_token,
      refreshToken: body.refresh_token ?? current.refreshToken,
      expiresAt: body.expires_at,
    };
    this.opts.store.write(next);
    return next;
  }
}
