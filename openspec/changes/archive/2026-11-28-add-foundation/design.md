## Context

The repo contains only PLAN.md and OpenSpec setup, so this is a greenfield project. See proposal.md for motivation and specs/ for the required behaviour. The design choices below are shaped by these constraints:

- The user's active Node is v26 (managed by mise). `node:sqlite` is built in and works there without flags; native addons like `better-sqlite3` often lag behind new Node majors and need a C toolchain to build.
- Strava's read limits are low (by default about 100 requests per 15 minutes and 1,000 per day), so the client's rate-limit handling has to be correct from day one. Later milestones will run background jobs against it.
- Ink renders React to the terminal; every service needs to be reachable from components without global singletons, so tests can swap them.

## Goals / Non-Goals

**Goals:**
- One composition point (`createServices`) that wires config, paths, token store, database, API client and clock, used by both the CLI subcommands and the Ink app.
- Every external effect (fetch, clock, browser opener, filesystem roots) can be injected, so all specs can be tested without the network or a real home directory.
- A schema and migration mechanism that later milestones extend by appending migrations.

**Non-Goals:**
- Syncing activities (milestone 2). This change only provides `listActivities` and the table it will fill.
- Tables for streams, segment efforts, laps, gear and daily load. Each arrives as a migration in the milestone that first uses it, so its shape is designed alongside the code that needs it.
- Packaging as a single binary, or publishing to npm.
- A first-run wizard for entering credentials. For now, config file or environment variables only.

## Decisions

### Runtime and build
- **ESM TypeScript, Node ≥ 22.13** (`engines` in package.json). `tsx` for `npm run dev`; `tsup` bundles `src/cli.tsx` into `dist/cli.js` with a shebang, exposed through `"bin": { "strava-tui": "dist/cli.js" }`. Use `npm link` for local install.
- `tsc --noEmit` for type-checking (tsup does not type-check). `vitest` for tests.

### SQLite: `node:sqlite` instead of `better-sqlite3`
PLAN.md chose `better-sqlite3`. We switch to the built-in `node:sqlite` (`DatabaseSync`): it adds no native build step and no prebuild lag on Node 26, and its synchronous API matches `better-sqlite3` closely.
- *Alternative considered:* `better-sqlite3`. It's faster and battle-tested, but it's a native addon. Keeping all SQL behind `src/db/` means switching back later only touches one module.
- *Alternative considered:* a JSON file cache. It can't query cheaply once there are thousands of rides, and fitness calculations need range scans.

### Migrations
Migrations live in an ordered array in `src/db/migrations.ts` (`{ version, sql }`), tracked with `PRAGMA user_version`. Each migration runs inside `BEGIN IMMEDIATE … COMMIT`, which also sets `user_version`. If `user_version` is greater than the latest known version, startup aborts. WAL mode and `foreign_keys=ON` are set when the database is opened.

Migration 1 creates:
- `athlete(id INTEGER PRIMARY KEY, firstname, lastname, measurement_pref, ftp, raw_json, fetched_at)`
- `activities(id INTEGER PRIMARY KEY, sport_type, name, start_date_utc, start_date_local, distance_m, moving_time_s, elapsed_time_s, elevation_gain_m, avg_speed_mps, max_speed_mps, avg_hr, max_hr, avg_watts, weighted_avg_watts, trainer INTEGER, gear_id, summary_polyline, raw_json, fetched_at)`, indexed on `start_date_utc DESC`
- `sync_state(key TEXT PRIMARY KEY, value TEXT, updated_at)`
- `api_usage(id INTEGER PRIMARY KEY CHECK (id = 1), snapshot_json, recorded_at)`, which holds a single row

Activities are upserted with `INSERT … ON CONFLICT(id) DO UPDATE`. The rides-only filter lives in the repository (`RIDE_SPORT_TYPES` constant), so every writer goes through it.

### Config
- `smol-toml` parses TOML (small, no dependencies, and reports line numbers). A hand-written validator checks the small schema, producing `ConfigError { path, key?, line?, expected }`. This is cheaper than adding zod for four keys; we can revisit if config grows.
- Resolution order for credentials: environment variable, then config file. Paths come from `XDG_*`, falling back to `os.homedir()`, and the env and home directory are injectable for tests.

### Auth flow
- `node:http` server on the configured port, listening on both `127.0.0.1` and `::1` (whichever bind succeeds; at least one is required). The redirect URI uses `localhost`, which Strava always allows as a callback domain. Browsers may resolve `localhost` to either IPv4 or IPv6, hence the dual bind.
- `state` comes from `crypto.randomBytes(16)` as hex. The code is exchanged with `POST https://www.strava.com/oauth/token`. The granted scopes come from the callback's `scope` query parameter and are checked before tokens are stored.
- The `open` package launches the browser, and is injected so tests don't open one.
- **Token store:** `tokens.json` is written to `tokens.json.tmp` with mode 0600, then `rename()`d over the original, which is atomic on the same filesystem. Refresh is single-flight: a module-level `Promise | null` that concurrent callers await.
- **Logout:** `POST https://www.strava.com/oauth/deauthorize` with a 5-second timeout, best effort, then unlink the file.

### API client
- A thin `StravaClient` class with `request<T>(path, { query, priority })`, plus typed helpers `getAthlete()` and `listActivities(params)`. Response types are hand-written in `src/api/types.ts` and cover only the fields we use; `raw_json` keeps everything else.
- Failures are a `StravaError` class with a `kind` discriminant, matching the spec's list. `AbortSignal.timeout(30_000)` sets the per-request timeout.
- **Retries:** for 5xx and network errors on GET, retry up to 2 times with 500ms and 1500ms backoff plus jitter. 4xx responses are never retried, except one refresh-and-retry on 401.
- **Rate limiter** (`src/api/rateLimit.ts`): a pure module with an injected clock.
  - `parseHeaders(headers) → Snapshot { overall: {short, daily}, read?: {short, daily}, recordedAt }`
  - `effectiveUsage(snapshot, now)` zeroes the short window once `now` is past the next quarter-hour boundary (UTC), and the daily window after UTC midnight.
  - The budget check uses the `read` limits when present (every endpoint we call is a GET), otherwise `overall`. The threshold is 0.8 and isn't configurable yet.
  - A 429 sets `lockedUntil` to the next quarter-hour boundary, or the next UTC midnight if daily usage ≥ limit.
  - The limiter is a tiny event emitter. Ink subscribes through `useSyncExternalStore`. Snapshots are persisted to `api_usage` after each response (one tiny write; no debounce needed at these request volumes).

### CLI and Ink shell
- Commands are parsed with `node:util` `parseArgs` and a small dispatch table, with no CLI framework. The surface is five commands.
- The Ink app gets services through a React `ServicesContext`. Structure: `<App>` → `<Header>`, `<Main>` (placeholder), `<StatusBar>`, `<HelpOverlay>`. A `useAthlete()` hook reads from the database synchronously, then refreshes in the background with `interactive` priority. A `network` error sets an "offline" flag shown in the status bar.
- **Errors:** expected failures are `AppError` subclasses (`ConfigError`, `StravaError`, `MigrationError`, `AuthError`) that carry a user message. The top-level handler prints `err.message` (plus the stack if `STRAVA_TUI_DEBUG=1`) and sets the exit code. Anything else is treated as a bug and always prints its stack.

### Testing approach
- Unit tests: config validation, path resolution, rate-limit parsing and windows (fake clock), migrations (in-memory database), repository upsert and the rides filter, token store permissions (temp directory).
- Integration tests: the auth server driven by a real `fetch` against localhost with a stubbed token endpoint; the client with a fake `fetch` that returns scripted responses (401→refresh→200, 429, 502×3, network error).
- Ink tests: `ink-testing-library` for signed-in, signed-out, offline and help-overlay states.

## Risks / Trade-offs

- [`node:sqlite` is newer and less proven than `better-sqlite3`] → Keep it behind `src/db/`; switching back is local. Pin `engines.node >= 22.13`.
- [Strava's exact default limits vary by app and change over time] → Never hard-code limits; always use header values. Before the first response, assume no budget pressure.
- [Rate-limit snapshots go stale when requests come from other apps using the same Strava API app] → Acceptable for a personal app; the next response corrects the snapshot.
- [Dual-binding `::1` fails on hosts with IPv6 disabled] → Treat `::1` bind failure as non-fatal when `127.0.0.1` succeeded.
- [The client secret sits in a plaintext config file] → Recommend file mode 0600 in the "credentials not configured" message, and support environment variables for people who use a secret manager. OS keychain integration is out of scope.
- [Hand-written API types drift from Strava] → `raw_json` is stored for every record, so later milestones can add fields without refetching.
