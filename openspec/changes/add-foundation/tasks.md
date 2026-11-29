## 1. Project scaffolding

- [x] 1.1 Initialize git and add `.gitignore` (node_modules, dist, coverage, `.env*`)
- [x] 1.2 Create `package.json` (ESM, `engines.node >= 22.13`, `bin.strava-tui = dist/cli.js`, scripts: `dev`, `build`, `typecheck`, `test`, `lint`)
- [x] 1.3 Install dependencies: `ink`, `react`, `@inkjs/ui`, `smol-toml`, `open`; dev: `typescript`, `tsx`, `tsup`, `vitest`, `ink-testing-library`, `@types/node`, `@types/react`
- [x] 1.4 Add `tsconfig.json` (strict, `jsx: react-jsx`, `module/moduleResolution: NodeNext`) and `tsup.config.ts` (single entry `src/cli.tsx`, shebang banner)
- [x] 1.5 Add `vitest.config.ts`, and check that `npm run typecheck`, `npm test` and `npm run build` all pass on an empty skeleton

## 2. Errors, paths and config

- [x] 2.1 Create `src/errors.ts` with an `AppError` base and `ConfigError`, `AuthError`, `MigrationError` subclasses that carry user-facing messages
- [x] 2.2 Create `src/paths.ts`: resolve the config and data directories from `XDG_*` (empty treated as unset) with home fallback, using an injected env and home directory; `ensureDirs()` creates them with mode 0700
- [x] 2.3 Create `src/config.ts`: load `config.toml` with smol-toml, validate `strava.client_id`, `strava.client_secret`, `strava.redirect_port`, `units`, apply defaults and the `STRAVA_CLIENT_ID`/`STRAVA_CLIENT_SECRET` overrides, and raise `ConfigError` with path, key or line, and expected values
- [x] 2.4 Tests: default and XDG paths, directory modes, missing file uses defaults, env overrides file, invalid `units`, malformed TOML reports its line, and the secret never appears in error text

## 3. Local store

- [x] 3.1 Create `src/db/open.ts`: open `strava.db` with `node:sqlite` `DatabaseSync`, set WAL and `foreign_keys=ON`
- [x] 3.2 Create `src/db/migrations.ts`: migration runner using `PRAGMA user_version`, one transaction per migration, and a `MigrationError` on failure or when the database is newer than the app
- [x] 3.3 Write migration 1: the `athlete`, `activities` (plus the start-date index), `sync_state` and `api_usage` tables, per design.md
- [x] 3.4 Create `src/db/repo.ts`: `saveAthlete`/`getAthlete`, `upsertActivity` (with the `RIDE_SPORT_TYPES` filter, returning `saved` or `skipped`), `getSyncState`/`setSyncState`, `saveApiUsage`/`loadApiUsage`
- [x] 3.5 Tests (in-memory database): fresh database reaches the latest version, pending migrations apply in order, a failing migration rolls back, a newer database is refused, upsert doesn't duplicate, raw JSON round-trips, Run is skipped and VirtualRide is stored with the trainer flag

## 4. Rate limiter

- [x] 4.1 Create `src/api/rateLimit.ts`: `parseHeaders` for the overall and read limit/usage headers, a `Snapshot` type and an injected clock
- [x] 4.2 Implement window logic: `effectiveUsage` zeroes the 15-minute window past the quarter-hour boundary (UTC) and the daily window past UTC midnight; `lockedUntil` after a 429
- [x] 4.3 Implement `checkBudget(priority)`: refuse `background` requests at ≥ 80% of the read limits (or overall limits as fallback), always allow `interactive` requests unless locked
- [x] 4.4 Add a subscribe/emit API, and load and persist snapshots through the repository
- [x] 4.5 Tests: header parsing (`37,412` of `100,1000`), rollover 10:14→10:16, daily rollover, 82/100 background refused and interactive allowed, a 429 locks until the next boundary, the snapshot is reloaded after restart, subscribers are notified

## 5. Auth

- [x] 5.1 Create `src/auth/tokenStore.ts`: read `tokens.json` (corrupt file means signed out), atomic write via temp file + rename with mode 0600, delete
- [x] 5.2 Create `src/auth/refresh.ts`: a single-flight `getValidAccessToken()` that refreshes within 5 minutes of expiry, persists rotated tokens, and maps a 400 or 401 response to `not_signed_in`
- [x] 5.3 Create `src/auth/oauthServer.ts`: loopback server (`127.0.0.1` required, `::1` best effort), random `state`, `/callback` handling (state mismatch, `access_denied`, missing scopes), success and error HTML pages, 5-minute timeout, port-in-use error
- [x] 5.4 Create `src/auth/flow.ts`: build the authorize URL, print it and open it with the injected opener, exchange the code at `/oauth/token`, check scopes, store tokens, return the athlete summary
- [x] 5.5 Implement logout: best-effort `/oauth/deauthorize` with a 5-second timeout, then delete tokens, reporting when the remote revoke failed
- [x] 5.6 Tests: token file mode and atomicity, corrupt file, near-expiry refresh, three concurrent calls send one refresh, revoked refresh token, callback state mismatch keeps waiting, denial exits with no tokens, missing `activity:read_all` is rejected, timeout, port in use, logout while offline

## 6. API client

- [x] 6.1 Create `src/api/types.ts` with minimal `Athlete`, `SummaryActivity` and token response types
- [x] 6.2 Create `src/api/client.ts`: `StravaClient.request` with an injected fetch, bearer token from the refresher, 30-second timeout, `StravaError` kinds, one refresh-and-retry on 401, backoff retries for 5xx and network errors on GET, and the rate limiter hooked in before and after every request
- [x] 6.3 Add helpers `getAthlete()` and `listActivities({ before, after, page, perPage })`
- [x] 6.4 Tests with a scripted fake fetch: fetch athlete, list page, 401→refresh→200, 401→401 gives `unauthorized`, 502×3 gives `server_error` after 3 attempts, network error gives `network`, 429 lockout sends no further HTTP requests, `budget_exhausted` sends no HTTP request

## 7. Services and CLI

- [x] 7.1 Create `src/services.ts`: `createServices({ env, home, fetch, clock, openBrowser })` wiring paths, config, database, repository, token store, refresher, rate limiter and client
- [x] 7.2 Create `src/cli.tsx`: `parseArgs` dispatch for no subcommand, `auth`, `auth status`, `logout`, `--help`, `--version`, with usage on stderr and exit code 2 for unknown input
- [x] 7.3 Add a top-level error handler: print `AppError` messages without a stack, honour `STRAVA_TUI_DEBUG=1`, always print stacks for unexpected errors
- [x] 7.4 Implement `auth status` output (signed in, athlete ID, scopes, expiry, with exit 1 when signed out) and a "credentials not configured" message linking to strava.com/settings/api with callback-domain and file-mode tips
- [x] 7.5 Tests: help, version, unknown subcommand gives exit 2, status signed in and out, no secrets in status output, debug flag toggles the stack trace

## 8. Ink shell

- [x] 8.1 Create `src/app.tsx` with `ServicesContext` and the layout: `Header`, placeholder `Main`, `StatusBar`, `HelpOverlay`
- [x] 8.2 Create a `useAthlete()` hook: cached athlete first, then a background refresh with `interactive` priority that saves to the database, and an offline flag on `network` errors
- [x] 8.3 Create a `useRateLimit()` hook through `useSyncExternalStore`; `StatusBar` shows the 15-minute and daily read usage and the offline indicator
- [x] 8.4 Add a signed-out view showing the `strava-tui auth` instructions, without making any API calls
- [x] 8.5 Add global keys: `q`/`Ctrl+C` quit and restore the terminal, `?` toggles help, `Esc` closes it
- [x] 8.6 Tests (ink-testing-library): cached name renders before fetch, loading then name on first launch, offline indicator, signed-out view makes no fetch, help overlay toggles

## 9. Verification

- [x] 9.1 Run `npm run typecheck`, `npm test` and `npm run build`; all pass
- [x] 9.2 Manual end-to-end test: create a Strava API app, run `strava-tui auth` against real Strava, then `auth status`, launch the shell and check the athlete name and rate-limit usage, then `logout`
- [x] 9.3 Add a short README section on setup (creating the Strava app, config file, `npm link`) and point PLAN.md's tech stack at `node:sqlite`
