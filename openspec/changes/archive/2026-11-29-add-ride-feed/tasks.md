## 1. Store and types

- [x] 1.1 Extend `src/api/types.ts`: `SummaryActivity` gains `pr_count?`, `suffer_score?` and `device_watts?`, and `Athlete` gains `bikes?: { id; name; retired? }[]`
- [x] 1.2 Add migration 2 in `src/db/migrations.ts`: `pr_count` and `suffer_score` columns filled from `raw_json` via `json_extract`, plus the `gear` table
- [x] 1.3 `Repo.upsertActivity` returns `"new" | "updated" | "skipped"`, and stores `pr_count` and `suffer_score`; add `upsertActivities(page)`, which runs in one transaction and returns counts
- [x] 1.4 `Repo.saveAthlete` replaces the gear rows from `athlete.bikes` in the same transaction; add `listGear()`
- [x] 1.5 Add `listFeedRides()` (lightweight columns, newest first), `latestStartUtc()`, `deleteRide(id)` and `deleteRidesInWindow(fromUtc | null, keepIds)` (atomic, via `json_each`, returning a count)
- [x] 1.6 Tests: an upgrade from v1 fills `pr_count`/`suffer_score`; new/updated/skipped results; bikes are replaced (renamed, added, removed); window deletion leaves rides outside the window and kept IDs alone; ordered listing; `listFeedRides` on 10,000 rows runs under 200 ms

## 2. Config and rate limiter

- [x] 2.1 `src/config.ts`: parse `[sync] interval_minutes` (an integer, 0 or 5..1440, default 15) into `config.sync.intervalMinutes`, with the actionable `ConfigError`
- [x] 2.2 `RateLimiter.checkBudget` attaches `resetAt` to `budget_exhausted`: the next quarter hour for the short window, or the next UTC midnight for the daily window
- [x] 2.3 Tests: interval default, interval set to 30, 0 is accepted, 2 is rejected with the key, path and allowed values; `budget_exhausted` `resetAt` for the short and daily cases

## 3. Sync engine

- [x] 3.1 Create `src/sync/engine.ts` with `SyncState` and `SyncOutcome` types, `getState`/`subscribe`, a `dataVersion` counter, and injected clock and timers
- [x] 3.2 Implement the backfill: a `before` cursor taken from the oldest activity of any sport, plus 1 s with forced progress; the page and cursor are persisted in one transaction; `backfill.complete` is set on an empty page
- [x] 3.3 Implement the incremental sync: `after = latest − 7 days`, paging by `page` until a short page, collecting seen IDs
- [x] 3.4 Implement reconciliation: window deletion only after every page succeeds
- [x] 3.5 Implement full mode: re-page all history without a persisted cursor, reconcile all history, guard against an empty first page while rides are cached, and set `backfill.complete`
- [x] 3.6 Implement priority handling (`priority` and `backfillPriority`), the `budget_exhausted` → `paused { until }` state with a timer resume, the `rate_limited` → `error` state with `resetAt`, and updating `sync.last_success_at` only on success
- [x] 3.7 Tests (fake fetch, fake clock and timers): a 450-activity backfill over 3 pages, a page ending in a Run that is used as the cursor, resume after a failure on page 3, a new ride plus a late upload caught by the overlap, a rename picked up, a deletion and a sport change removed, no deletion after a partial failure, a full resync removing an old ride, the empty full page guard, a pause at 80/100 with resume after the window, a 429 reporting the reset, outcome counts, and a failure leaving `last_success_at` unchanged

## 4. Scheduler

- [x] 4.1 Create `src/sync/scheduler.ts`: one run in flight and one pending slot (upgraded to full or interactive as needed), an interval timer armed after each run (none when the interval is 0), triggers `launch()`, `manual()` and `full()`, and `stop()`
- [x] 4.2 Wire the engine and scheduler into `src/services.ts`, and have `close()` stop the scheduler
- [x] 4.3 Tests: three `r` presses during a run cause exactly one follow-up run; the interval fires 15 minutes after completion; interval 0 arms no timer; the interval tick uses background priority and launch uses interactive

## 5. `strava-tui sync` command

- [x] 5.1 Add `sync` and `--full` to `parseArgs` dispatch and `USAGE`; an unknown flag gives exit 2
- [x] 5.2 Implement `cmdSync`: when signed out, exit 1 without HTTP requests; fetch and save the athlete (bikes); run the engine at interactive priority; print one plain progress line per page and the summary line (`N new, N updated, N removed · N rides cached`)
- [x] 5.3 Tests: success summary and exit 0, signed out exits 1 with no requests, a 429 exits 1 with the reset time and the backfill cursor kept, `--full` removes a deleted ride, the output has no ANSI escapes, an unknown flag exits 2, `--help` lists `sync`

## 6. Feed logic (pure)

- [x] 6.1 `src/format.ts`: units-aware distance (1 dp), elevation and speed; `H:MM:SS`/`M:SS` durations; `rideDate` (`Mon 24 Nov` or `24 Nov 2025`); naive parsing of `start_date_local`; `en-US` thousands separators
- [x] 6.2 `src/feed/fuzzy.ts`: a case-insensitive subsequence match
- [x] 6.3 `src/feed/filter.ts`: an `isIndoor` helper; date presets (all, 30d, 90d, this year, custom); environment; bike (named, unknown, none); minimum distance in the configured unit; combined with search
- [x] 6.4 `src/feed/weekly.ts`: 12 Monday-start local-week buckets, this week's total, the 12-week average, and sparkline glyphs (empty week → `▁`)
- [x] 6.5 `src/feed/columns.ts`: `layoutColumns(width)` using the spec's drop order, a 2-cell icon column, a flexible name width, and `…` truncation
- [x] 6.6 Tests: imperial `25.0 mi`/`2,001 ft`, `30:05`, date formats, `mrnloop` matches "Morning Loop" but not "Evening Ride", the indoor/outdoor rules, an invalid custom date, a gap week, the sparkline ignoring filters, layout at 60, 80 and 160 columns with no overflow

## 7. Shell, screens and key routing

- [x] 7.1 Refactor `src/app.tsx`: a screen stack (`feed` | `ride`), a `FocusContext` (text-input focus, overlay open), a global `useInput` for `q`/`?`/`r` that is inactive while an input has focus, and per-screen handlers active only on top of the stack
- [x] 7.2 Add the `useFeedState()` store created in `App` (selection ID, offset, search, filters), so it survives navigation
- [x] 7.3 Add a `useSync()` hook (`useSyncExternalStore` over the engine) and a `useFeedRides()` hook (re-queries on `dataVersion`); start `scheduler.launch()` after the first render when signed in
- [x] 7.4 `StatusBar`: show the sync state (idle, syncing with phase and count, paused until a time, offline, error) and the last sync time ("synced 4m ago" or "never synced") next to the rate-limit usage
- [x] 7.5 `HelpOverlay`: accept the active screen's key list alongside the global keys, including `r`

## 8. Feed screen

- [x] 8.1 `components/Table.tsx`: windowed rendering sized to the terminal rows, a full-width selection highlight (a subtle shade of the terminal background across every column and gap, plus a `›` marker; background detected via OSC 11 with a `COLORFGBG`/dark fallback, delivered through a `ThemeContext`), muted `—` cells, a blank power cell for outdoor rides, a blank PR count of 0, and re-layout on `resize`
- [x] 8.2 `screens/Feed.tsx`: the sparkline header, the active filter and search summary, the table, and the empty states ("syncing your rides… N so far", "no rides found", "no rides match" with a hint for clearing)
- [x] 8.3 Navigation: `j`/`k`/`↑`/`↓`, `g`/`G`, `PgUp`/`PgDn` with clamping at the ends; the selection kept by ride ID across data changes
- [x] 8.4 `components/SearchBar.tsx`: `/` opens a `TextInput` that claims focus; live filtering; `Enter` keeps the search, `Esc` clears it; `Esc` in the feed clears an applied search
- [x] 8.5 `components/FilterPanel.tsx`: a modal form for date range (presets or custom), environment, bike options from `listGear()` and the rides' gear IDs, and minimum distance; inline date errors; `Enter` applies and `Esc` cancels
- [x] 8.6 `screens/RidePlaceholder.tsx`: name, date, sport type, bike name or "no bike", and a "detail coming soon" note; `o` opens `https://www.strava.com/activities/<id>` through `openBrowser`; `Esc` pops back to the feed

## 9. UI tests and wrap-up

- [x] 9.1 Ink tests: an offline launch shows cached rides; a new ride arriving keeps the selection; the empty cache while syncing; `G` reaches the oldest ride; scrolling past the window; `k` at the top
- [x] 9.2 Ink tests: typing `q` and `?` in search doesn't quit or open help; search and filters combine; the indoor filter summary; open a ride, `Esc`, and the selection, scroll and filters are restored; the status bar sync states; `r` starts a sync
- [x] 9.3 Update `README.md` with the `sync` command, `sync.interval_minutes`, and the feed keys
- [x] 9.4 Run `npm run typecheck`, `npm test` and `npm run build`, and fix any failures
