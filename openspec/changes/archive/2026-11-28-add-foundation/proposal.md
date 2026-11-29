## Why

strava-tui has a plan (PLAN.md) but no code. Every later milestone (feed, ride detail, charts, map, fitness) needs the same groundwork: a runnable Ink app, a place for config and data on disk, a signed-in Strava session, an API client that respects Strava's tight rate limits, and a local database to cache into. This change builds that groundwork once, so later changes add features rather than plumbing.

## What Changes

- Scaffold a TypeScript + Ink project with dev, build, test and type-check scripts, runnable as a `strava-tui` command.
- Add a CLI entry point with subcommands: `strava-tui auth` (sign in), `strava-tui auth status`, `strava-tui logout`, plus `--help` and `--version`. Running `strava-tui` with no subcommand launches the TUI.
- Add configuration loading from `~/.config/strava-tui/config.toml` (XDG-aware), with environment-variable overrides for the Strava client ID and secret, and validation that gives clear error messages.
- Add Strava OAuth sign-in through a temporary localhost callback server, secure token storage (file mode 0600), and automatic access-token refresh.
- Add a typed Strava API client that sends authenticated requests, refreshes on expiry, maps errors into typed failures, and tracks rate-limit usage from response headers, persisting it across runs.
- Add a local SQLite database in `~/.local/share/strava-tui/` (XDG-aware) with versioned migrations and the initial tables the next milestone needs: athlete, activities (summary), sync state and API usage.
- Add a minimal TUI shell that proves everything works end to end: it shows the signed-in athlete's name, a status bar with rate-limit usage, and a `?`/`q` key layer. If the user isn't signed in, it shows how to sign in instead.

## Capabilities

### New Capabilities
- `app-config`: where config and data live on disk, the config file format, environment overrides and validation errors.
- `strava-auth`: OAuth sign-in, token storage, token refresh, sign-out and status reporting.
- `strava-api-client`: authenticated Strava requests, error handling, and rate-limit tracking and budgeting.
- `local-store`: the local database's location, versioned migrations and the initial cached data (athlete and ride summaries).
- `cli-shell`: the `strava-tui` command, its subcommands, and the minimal interactive shell (signed-in banner, status bar, help and quit keys).

### Modified Capabilities
<!-- None: no existing specs. -->

## Impact

- **New code:** everything under `src/` (`cli`, `app`, `config`, `api`, `db`, `components`), plus `package.json`, `tsconfig.json`, and build and test config.
- **Dependencies:** `ink`, `react`, `@inkjs/ui`, `smol-toml`, `open`; dev: `typescript`, `tsx`, `tsup`, `vitest`, `ink-testing-library`, `@types/node`, `@types/react`.
- **Runtime requirement:** Node ≥ 22.13, needed for the built-in `node:sqlite` (see design.md). This replaces PLAN.md's choice of `better-sqlite3`.
- **External:** the user must register a personal Strava API app and set its callback domain to `localhost`.
- **Filesystem:** creates `~/.config/strava-tui/` (config and tokens) and `~/.local/share/strava-tui/` (database).
