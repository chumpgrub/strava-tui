## Why

The foundation milestone shipped a signed-in shell with a placeholder where the rides should be. Milestone 2 from PLAN.md fills that space. It pulls the athlete's ride history into the local store and presents it as a fast, keyboard-driven feed, which is the home screen every later milestone (ride detail, charts, map, fitness) builds on. Without a populated cache and a feed, there is nothing to drill into.

## What Changes

- **Sync engine.** On first run, a full-history backfill pages backwards through `/athlete/activities` (200 per page, summaries only). It resumes where it stopped if interrupted. After that, an incremental sync fetches anything newer than the latest cached ride, with a 7-day overlap so late uploads and recent edits are caught. Rides deleted on Strava, or changed to another sport, are removed from the cache within that overlap window, and across all history on a full resync. Background sync work respects the existing rate-limit budget: it pauses at 80% and resumes after the window resets.
- **`strava-tui sync` subcommand.** Runs the same sync without the TUI, printing progress and a summary (new / updated / removed). `--full` re-fetches all history and reconciles deletions. Meant for scripting and cron.
- **Sync in the TUI.** A sync runs on launch, then repeats on an interval set by a new `sync.interval_minutes` config key (default 15, `0` turns the timer off). `r` forces a sync at any time.
- **Ride feed screen** replaces the placeholder. It is a scrollable table of rides, newest first, with these columns: date, name, outdoor 🚴 / indoor 🏠 icon, distance, moving time, elevation, average speed, average HR, average power (indoor only), PR count and relative effort. Missing values render as a muted dash, and columns drop away gracefully on narrow terminals.
- **Navigation:** `j`/`k`/`↑`/`↓`, `g`/`G`, `PgUp`/`PgDn`. `Enter` opens a ride. For now it opens a placeholder ride view, since ride detail is milestone 3. That view shows the name, date and bike, `o` opens the ride on strava.com, and `Esc` returns.
- **Search:** `/` opens a fuzzy (subsequence, case-insensitive) search on the ride name.
- **Filters:** `f` opens a filter panel for date range, outdoor / indoor / all, bike, and minimum distance.
- **Weekly sparkline header:** distance per week for the last 12 weeks.
- **Status bar** gains the sync state (idle / syncing with progress / paused until a time / offline / error) and the last successful sync time, next to the existing rate-limit usage.
- **Local store:** a new migration adds PR count and relative effort to cached rides, plus a `gear` table holding bike names (taken from the athlete profile) for the bike filter and display. Saves report whether a ride was new or updated.
- The feed honours the existing `units` setting (metric / imperial) for distance, elevation and speed.

## Capabilities

### New Capabilities
- `ride-sync`: backfill, incremental and full sync of ride summaries, deletion reconciliation, budget-aware pausing, sync triggers (launch, interval, manual) and the `strava-tui sync` command's behaviour and output.
- `ride-feed`: the ride feed screen, which covers table content and formatting, missing-data handling, navigation, fuzzy search, the filter panel, the weekly sparkline, and opening a ride.

### Modified Capabilities
- `cli-shell`: adds the `sync` subcommand. The signed-in shell's main area now shows the feed instead of a placeholder, and the status bar shows sync status and last sync time. Global keys gain `r`, are suspended while a text input has focus, and the help overlay lists the current screen's keys.
- `local-store`: cached ride summaries also persist PR count and relative effort. Bikes are cached. Saves distinguish new from updated, and rides can be deleted during reconciliation.
- `app-config`: new `sync.interval_minutes` key with validation.

## Impact

- **New code:** `src/sync/` (sync engine and scheduler), `src/screens/Feed.tsx`, `src/screens/RidePlaceholder.tsx`, `src/components/` (Table, Sparkline, FilterPanel, SearchBar), `src/format.ts` (units-aware formatting), and `src/feed/` (pure filter, search and weekly-aggregation logic).
- **Modified code:** `src/db/migrations.ts` (migration 2), `src/db/repo.ts`, `src/config.ts`, `src/main.tsx` (sync command and usage text), `src/app.tsx` (screen stack, key routing), `src/components/StatusBar.tsx` and `HelpOverlay.tsx`, and `src/services.ts`.
- **API usage:** first-run backfill costs about one request per 200 activities of any sport. Incremental syncs usually cost one request. Background syncs never push past the 80% budget threshold.
- **Dependencies:** none new. Text input uses `@inkjs/ui`'s `TextInput`, which is already installed.
- **Resolves PLAN.md open questions:** the feed shows full history, and a ride is indoor when `sport_type === "VirtualRide"` or `trainer` is true.
