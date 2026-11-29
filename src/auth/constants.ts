export const STRAVA_OAUTH = {
  authorize: "https://www.strava.com/oauth/authorize",
  token: "https://www.strava.com/oauth/token",
  deauthorize: "https://www.strava.com/oauth/deauthorize",
} as const;

export const REQUIRED_SCOPES = ["read", "activity:read_all", "profile:read_all"] as const;

/** Refresh the access token when it expires within this many seconds. */
export const REFRESH_MARGIN_S = 5 * 60;

export const AUTH_TIMEOUT_MS = 5 * 60 * 1000;

export type FetchFn = typeof fetch;
