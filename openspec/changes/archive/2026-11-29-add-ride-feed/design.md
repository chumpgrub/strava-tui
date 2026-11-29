## Context

The foundation (see `openspec/specs/`) provides `createServices()`, a `Repo` over `node:sqlite` with migration 1, a `StravaClient` with `listActivities({ before, after, page, perPage })`, and a `RateLimiter` that refuses `background` requests at 80% and locks all requests after a 429. It also provides a single-screen Ink shell whose `useAthlete()` refreshes `GET /athlete` on launch. Today `budget_exhausted` errors carry no reset time, the shell has no screen concept, and `App` owns a single global `useInput`.

See proposal.md for scope, and `specs/` for the required behaviour. This document covers how.

## Goals / Non-Goals

**Goals:**
- A sync engine with no UI dependency, shared by the TUI and the `sync` command, and testable with the existing fake fetch and an injected clock and timers.
- Feed logic (filter, fuzzy match, weekly totals, column layout, formatting) in pure functions, unit-tested without Ink.
- A small screen stack and key-routing model that milestones 3–7 can extend without rewriting `App`.

**Non-Goals:**
- Fetching activity detail, streams, laps or segments (milestone 3). The ride view is a placeholder.
- Sorting by columns other than date, or saving filters between sessions.
- Handling a switch to a different Strava athlete. Multiple accounts are a PLAN non-goal, so a different sign-in keeps the previous athlete's cached rides. That is noted as a risk below.
- Cross-process locking between a running TUI and a concurrent `strava-tui sync`. WAL mode and idempotent upserts make overlap harmless.

## Decisions

### Sync engine (`src/sync/engine.ts`)
`SyncEngine` holds `repo`, `client` and `clock`. Timers live in the scheduler. It exposes:
- `run(opts: { full?: boolean; priority: Priority; backfillPriority: Priority }) → Promise<SyncOutcome>`, where `SyncOutcome = { added, updated, removed, finishedAt }`
- `getState()`/`subscribe()`, in the same shape as `RateLimiter`, so the UI uses `useSyncExternalStore`. `SyncState` is one of `idle`, `syncing` (with `{ phase, pages, stored }`), `paused` (with `{ until }`), or `error` (with `{ kind, message }`). It also carries `lastSuccessAt`.
- a `dataVersion` counter, bumped after every page save or deletion. The feed hook re-queries when it changes.

A run proceeds as follows:
1. **Backfill**, only if `sync_state['backfill.complete']` is absent. The cursor is `before = sync_state['backfill.before']`, or none on the first page. Each page is upserted in one transaction. The next cursor is the minimum `start_date` epoch across *all* returned activities (not just rides), plus 1 second, because `before` is exclusive and two activities can share a start second. If the new cursor is not lower than the old one, it is forced down by 1 to guarantee progress. The cursor is persisted with the page, in the same transaction. A page shorter than 200 (including an empty one) is the last, and sets `backfill.complete = 1`.
2. **Incremental.** `after = max(start_date_utc) − 7 days`, or nothing when the cache is empty. Page with `page = 1, 2, …` and `per_page = 200` until a page has fewer than 200 activities. Collect every returned activity ID (any sport). Upsert rides only.
3. **Reconcile.** If every incremental page succeeded, call `repo.deleteRidesInWindow(fromUtc = after, keepIds = seen)`. When `after` is undefined, the window is all history.
- **Full mode** replaces steps 1–3. It pages with `before` from now down to a short page, keeping all seen IDs in memory without persisting a cursor, and then reconciles over all history. It also sets `backfill.complete`.
- **Counts.** `repo.upsertActivity` now returns `"new" | "updated" | "skipped"`, found by a `SELECT 1` inside the page transaction.
- **Last success.** On success, `sync_state['sync.last_success_at']` is set to the current time.

*Alternative considered:* paging the backfill by `page=N` alone. A ride uploaded during the backfill shifts every page by one and can cause a skip. A `before` cursor is stable.

*Alternative considered:* tracking `updated_at` to detect edits. The list endpoint has no updated-since filter, so a fixed overlap window is the only cheap option. Seven days catches typical late uploads and post-ride renames, and usually fits in one page.

### Budget pauses
`RateLimiter.checkBudget` will attach `resetAt` to `budget_exhausted`: the next quarter-hour boundary if the short window is over threshold, or the next UTC midnight if the daily window is. This is a small, backwards-compatible change to `src/api/rateLimit.ts`. When the engine catches `budget_exhausted`, it enters `paused { until: resetAt }` and resolves `{ kind: "paused", until }`. The scheduler, which owns all timers so that "one sync at a time" lives in one place, arms a resume for `resetAt + 5s`. Progress is already persisted, so the resumed run simply continues. A `rate_limited` (429) error ends the run in `error` state with `resetAt`. The scheduler's next tick, or `r`, retries, and until then the limiter itself blocks requests before reset.

### Scheduler (`src/sync/scheduler.ts`)
The scheduler wraps the engine for the TUI. It allows one in-flight run and one pending slot:
- **Coalescing.** A trigger while a run is active fills the pending slot, upgrading it to `full` or to interactive priority if needed. It never queues a second one.
- **Interval timer.** After any run finishes, the scheduler arms a `setTimeout` for `interval_minutes`, which is cleared on the next trigger. With an interval of 0, no timer is armed.
- **Priorities.** Launch and `r` run with `{ priority: interactive, backfillPriority: background }`. Interval ticks run with both priorities set to background.
- **Shutdown.** `stop()` clears the timers when the app exits.

The CLI does not use the scheduler. It calls `engine.run()` once with both priorities set to `interactive`, because the user explicitly asked for the work.

### Bikes
Migration 2 adds a `gear(id TEXT PRIMARY KEY, name TEXT NOT NULL, retired INTEGER NOT NULL, fetched_at TEXT)` table. `repo.saveAthlete()` replaces the gear rows from `athlete.bikes` in the same transaction: it deletes the ones not present and upserts the rest. `GET /athlete` with `profile:read_all` returns a detailed athlete, including bikes. `useAthlete()` already calls `saveAthlete`, and the `sync` command fetches the athlete once before syncing, which also checks the sign-in cheaply. No `/gear/{id}` calls are made. Gear IDs that are not in the table display as "unknown bike" and are still filterable by ID.

### Migration 2
```sql
ALTER TABLE activities ADD COLUMN pr_count INTEGER;
ALTER TABLE activities ADD COLUMN suffer_score REAL;
UPDATE activities SET pr_count = json_extract(raw_json, '$.pr_count'),
                      suffer_score = json_extract(raw_json, '$.suffer_score');
CREATE TABLE gear (...);
```
The `SummaryActivity` type gains `pr_count?`, `suffer_score?` and `device_watts?`. The `Athlete` type gains `bikes?: { id, name, retired? }[]`.

The repo gains:
- `listFeedRides()`: lightweight columns only, with no `raw_json`, ordered by `start_date_utc DESC`
- `latestStartUtc()`
- `deleteRide(id)`
- `deleteRidesInWindow(fromUtc | null, keepIds)`: one `DELETE … WHERE (? IS NULL OR start_date_utc > ?) AND id NOT IN (SELECT value FROM json_each(?))`
- `listGear()`

### Feed data flow
The `useFeedRides()` hook loads `listFeedRides()` synchronously on mount, and again whenever `engine.dataVersion` changes. Filtering, search, weekly totals and layout are pure functions:
- **`src/feed/filter.ts`:** `applyFilters(rides, filters, now)`. Indoor means `sport_type === "VirtualRide" || trainer`. Date presets are computed against the local calendar.
- **`src/feed/fuzzy.ts`:** a case-insensitive subsequence test on the name. Order stays newest-first; there is no relevance ranking, because a feed sorted by date is easier to scan than one sorted by score.
- **`src/feed/weekly.ts`:** 12 Monday-start buckets. Strava's `start_date_local` is wall-clock time with a misleading `Z` suffix, so it is parsed as naive components (never through `new Date()` timezone conversion).
- **`src/feed/columns.ts`:** `layoutColumns(width)` returns the visible column set and the name width, following the drop order in the spec. Fixed columns have constant widths, and the icon is 2 cells wide.
- **`src/format.ts`:** gains units-aware `distance`, `elevation`, `speed` and `duration` functions, plus `rideDate(local, now)` and thousands separators. Numbers use the `en-US` locale for stable test output.

Loading every ride into memory is fine at personal scale. 10,000 rows of about 15 scalar fields each is a few MB, and filtering it in JS takes well under a frame. *Alternative considered:* SQL `WHERE` clauses for filters and `LIKE` for search. That gives worse fuzzy semantics and adds a query on every keystroke, with no real gain at this size.

### Rendering the table
`Table` renders only the rows in the visible window (`rows = terminalRows − header − sparkline − filter summary − status bar`), so Ink never lays out thousands of `<Box>`es. The component tracks `{ selectedId, offset }`. On data change, the selection index is recomputed from `selectedId`, falling back to the same index when that ride disappeared. Terminal size comes from `useStdout().stdout`, plus a `resize` listener that updates state.

### Selected-row highlight
The selected row is a `<Box backgroundColor>` as wide as the table, plus the `›` marker for terminals without colour. Its colour is a subtle shift of the terminal's background:
- **Detection.** Before Ink renders, `cmdTui` sends an OSC 11 query (`ESC ] 11 ; ? ST`) with stdin in raw mode, and waits up to 200 ms for the `rgb:` reply (`src/terminal/background.ts`). Most modern terminals answer; tmux answers with its own background.
- **Shade.** If the background's relative luminance is below 0.4, the highlight mixes 10% toward white; otherwise 7% toward black. This keeps the background's tint.
- **Fallback.** With no reply, `COLORFGBG` picks a light or dark preset, and the default is dark.
- **Delivery.** The colour reaches the table through a `ThemeContext`. Tests use the default theme.
- *Alternative considered:* a fixed ANSI colour (for example blue). It's readable everywhere, but it clashes with most themes, which is why it was rejected.
- *Risk:* a terminal that answers after the timeout leaks the reply into Ink's input. That reply is an `ESC ]…` sequence, so at worst it is read as an `Esc` key press at startup, which is harmless on the feed.

### Screens and key routing
`App` keeps a small stack: `type Screen = { kind: "feed" } | { kind: "ride"; id: number }`. Feed UI state (selection, offset, search, filters) lives in a `useFeedState()` store created in `App`, so popping back to the feed restores it exactly, even though `Feed` unmounts.

Key routing uses Ink's `useInput(handler, { isActive })`:
- A `FocusContext` records whether a text input owns the keyboard, and whether the help overlay is open.
- The global handler (`q`, `?`, `r`) is active only when no text input has focus. `Ctrl+C` is handled by Ink's `exitOnCtrlC`, so it always works.
- Each screen's handler is active only when it is the top of the stack, the overlay is closed, and no input has focus.
- Search and filter inputs use `@inkjs/ui` `TextInput` with their own `useInput` for `Esc` and `Enter`.

`HelpOverlay` takes a `screenKeys` list from the active screen.

### Filter panel
The filter panel is a modal form: `↑`/`↓` or `Tab` moves between fields, `←`/`→` cycles option fields, and custom date fields are `TextInput`s. `Enter` applies, after validating the dates with a strict `YYYY-MM-DD` round-trip check, and `Esc` cancels. The bike options are "any", the named bikes from `gear` (retired ones suffixed "(retired)"), "unknown bike" when any ride references an uncached gear ID, and "no bike".

### The sync command
`main.tsx` gains `sync` with a `--full` boolean via `parseArgs`. It builds services, returns exit 1 with the `not_signed_in` message if there are no tokens, fetches the athlete (saving bikes), then calls `engine.run()` and prints:
- one plain line per page, from engine state changes (for example `backfill · page 3 · 412 rides stored`)
- a summary at the end (`3 new, 0 updated, 0 removed · 1,204 rides cached`)

It never uses Ink, so piped output is plain. Errors go through the existing top-level `AppError` handler, which already prints `rate_limited` reset times.

### Config
`config.ts` validates `[sync] interval_minutes` as an integer, either 0 or in 5..1440, and exposes it as `config.sync.intervalMinutes`. The lower bound stops someone accidentally spending about 4 requests a minute on idle polling.

## Risks / Trade-offs

- **The 7-day overlap misses edits to older rides, or deletions older than a week.** → `strava-tui sync --full` covers this, and the help text mentions it. A periodic automatic full sync can come later if it proves necessary.
- **Emoji (🚴/🏠) width varies across terminals and fonts, which can misalign columns.** → The icon column is a fixed 2 cells wide, laid out with Ink's `string-width`. If it proves bad in practice, an ASCII fallback is a small follow-up (see Open Questions).
- **A full sync on a large history costs many requests (about 1 per 200 activities).** → The CLI uses interactive priority, so it is explicit and user-initiated. The TUI never triggers a full sync automatically.
- **An empty first page in full mode would delete every cached ride.** For example, Strava temporarily returning `[]`. → Full-mode reconciliation runs only if at least one page was non-empty, *or* the cache was already empty.
- **Signing in as a different athlete keeps the previous athlete's rides.** → This is out of scope here. A follow-up can clear the cached rides when `tokens.athleteId` differs from the cached athlete.
- **`suffer_score` is absent for rides without HR, or for non-subscribers.** → The cell renders a muted `—`, per the spec.

## Migration Plan

Migration 2 runs automatically at startup, inside the existing migration transaction. It backfills the new columns from `raw_json`, so no resync is needed. To roll back, run an older strava-tui, which will refuse the newer database (existing behaviour), or delete `strava.db` and resync.

## Open Questions

- Should there be an ASCII fallback for the indoor/outdoor icon, set by config or detected? This can be decided after trying the emoji in a few terminals, and it doesn't change the specs' behaviour (the icon column stays).
