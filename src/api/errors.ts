import { AppError } from "../errors.js";

export type StravaErrorKind =
  | "not_signed_in"
  | "unauthorized"
  | "forbidden"
  | "not_found"
  | "rate_limited"
  | "budget_exhausted"
  | "server_error"
  | "client_error"
  | "network";

const DEFAULT_MESSAGES: Record<StravaErrorKind, string> = {
  not_signed_in: "Not signed in to Strava. Run `strava-tui auth` to sign in.",
  unauthorized: "Strava rejected the access token. Run `strava-tui auth` to sign in again.",
  forbidden: "Strava denied access (a required permission may be missing). Run `strava-tui auth` to re-authorize.",
  not_found: "Strava could not find that resource.",
  rate_limited: "Strava rate limit reached.",
  budget_exhausted: "Background request skipped to stay within the Strava rate-limit budget.",
  server_error: "Strava is having problems right now. Try again later.",
  client_error: "Strava rejected the request.",
  network: "Could not reach Strava. Check your network connection.",
};

export class StravaError extends AppError {
  readonly kind: StravaErrorKind;
  readonly status?: number;
  /** For rate_limited: when requests may resume. */
  readonly resetAt?: Date;

  constructor(
    kind: StravaErrorKind,
    opts: { message?: string; status?: number; resetAt?: Date; cause?: unknown } = {},
  ) {
    let message = opts.message ?? DEFAULT_MESSAGES[kind];
    if (kind === "rate_limited" && opts.resetAt && !opts.message) {
      message += ` Requests resume at ${opts.resetAt.toLocaleTimeString()}.`;
    }
    super(message, { cause: opts.cause });
    this.kind = kind;
    this.status = opts.status;
    this.resetAt = opts.resetAt;
  }
}

export function isStravaError(err: unknown, kind?: StravaErrorKind): err is StravaError {
  return err instanceof StravaError && (kind === undefined || err.kind === kind);
}
