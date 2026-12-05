/**
 * Base class for expected, user-facing failures. The top-level handler prints
 * `message` without a stack trace (unless STRAVA_TUI_DEBUG=1).
 */
export class AppError extends Error {
  readonly exitCode: number;

  constructor(message: string, options: { exitCode?: number; cause?: unknown } = {}) {
    super(message, { cause: options.cause });
    this.name = new.target.name;
    this.exitCode = options.exitCode ?? 1;
  }
}

export class ConfigError extends AppError {
  readonly path: string;
  readonly key?: string;
  readonly line?: number;

  constructor(
    message: string,
    details: { path: string; key?: string; line?: number; cause?: unknown },
  ) {
    super(message, { cause: details.cause });
    this.path = details.path;
    this.key = details.key;
    this.line = details.line;
  }
}

/** Why sign-in failed, for callers that react differently (setup re-prompts on "invalid_client"). */
export type AuthErrorReason = "invalid_client" | "not_configured" | "other";

export class AuthError extends AppError {
  readonly reason: AuthErrorReason;

  constructor(message: string, options: { reason?: AuthErrorReason; exitCode?: number; cause?: unknown } = {}) {
    super(message, options);
    this.reason = options.reason ?? "other";
  }
}

export class MigrationError extends AppError {}

export function isAppError(err: unknown): err is AppError {
  return err instanceof AppError;
}
