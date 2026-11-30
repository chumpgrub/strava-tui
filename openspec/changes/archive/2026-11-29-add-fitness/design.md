## Context

`src/analysis/power.ts` already computes NP and TSS from a ride's watts and time streams, `ftp.ts` resolves the effective FTP, `zones.ts` normalises Strava's heart-rate zones, and `samples.ts` defines sample durations with 30-second pause gaps. The repo stores summaries in `activities`, streams compressed in `streams`, and athlete zones in `athlete_zones`; per-ride tables use `ON DELETE CASCADE` on `activities(id)`. The schema is at migration version 4. `DetailService` fetches detail and streams together, notifies subscribers per ride, and runs a 20-ride `prefetch` after each successful TUI sync (`services.ts`, `onSyncSuccess`). The limiter refuses background requests at 80 % of either window and throws `budget_exhausted` with a `resetAt`. `plotChart` draws one series per canvas with its own y range. The app shell keeps a `Screen[]` stack (`feed`, `ride`) and picks the help keys from the top screen. See proposal.md for why, and the specs for the required behaviour.

## Goals / Non-Goals

**Goals:**
- Load and trend calculations are pure functions in `src/analysis/`, tested without SQLite or Ink, like `power.ts`.
- Opening the Fitness screen with a cached history reads only the `ride_loads` table and the summaries; streams are decompressed only for rides whose load inputs changed.
- The backfill reuses `DetailService`, so a ride's fetch is never duplicated between the backfill and the ride screen.

**Non-Goals:**
- No incremental "recompute from the first changed day" for the trend. A full recursion over all days is O(days), a few thousand steps, and is simply rerun.
- No new status-bar indicator for the backfill; progress is shown on the Fitness screen only.
- No change to the 20-ride prefetch or to how the ride screen loads.

## Decisions

### Load computation and caching

`src/analysis/load.ts` exports `rideLoad(input) → { load: number | null, method: "power" | "hr" | "estimate" | "none", lowConfidence }`, taking the summary fields, an optional stream getter, the effective FTP and LTHR. The method order and hrTSS rate table are as in the `ride-metrics` spec; the rate table is a small array of `[lowerPercent, perHour]` pairs reused by both the stream and the estimate method. hrTSS uses `sampleDurations`, so pauses match zones and splits.

`effectiveLthr(configLthr, zones, configMaxHr) → { bpm, source } | null` lives beside `effectiveFtp` in `ftp.ts`, and `effectiveFtp` gains a matching `source`, so the sources line can name both. The precedence (config `lthr`, then Strava zone 4's lower bound, then 89 % of `max_hr`) is the one chosen for this change.

A new migration (version 5) adds:

```sql
CREATE TABLE ride_loads (
  activity_id     INTEGER PRIMARY KEY REFERENCES activities(id) ON DELETE CASCADE,
  load            REAL,            -- null: no load
  method          TEXT NOT NULL,
  low_confidence  INTEGER NOT NULL,
  ftp             INTEGER,         -- inputs the load was computed from
  lthr            INTEGER,
  streams_fetched_at TEXT,
  computed_at     TEXT NOT NULL
);
```

`Repo.listRideLoads()` joins `activities` with `ride_loads` and returns, per ride, the summary fields the trend needs plus the cached load and its inputs. A `LoadService` (in `src/fitness/loads.ts`) compares each row's inputs with the current FTP, LTHR and `streams_fetched_at`, recomputes the stale ones (reading streams through the repo only for those) and upserts them in one transaction. *Alternative:* computing loads on the fly every time. Rejected: 1,500 rides would decompress up to 1,500 stream sets on each open. *Alternative:* recomputing on save (in `saveStreams`). Rejected: FTP and LTHR changes also invalidate, so a single comparison at read time covers every cause.

Recomputing many rides after a big backfill or an FTP change could stall rendering, so the service works in chunks of 50 rides per tick (`setImmediate`) and notifies its listeners after each chunk; the screen renders with whatever is fresh and updates as chunks land.

### Trend

`src/analysis/fitness.ts` exports `fitnessTrend(rides, today) → { days: DayPoint[], firstDay }`, where `DayPoint = { day, load, ctl, atl, tsb, rides: RideRef[] }`, plus `formLabel(tsb)`, `fitnessChange`, `rampRate` and `periodTotals(rides, range, "week" | "month")`. Days are day numbers from `format.ts` (`dayNumber`, `parseLocalDate`), and weeks use `mondayOf` from `feed/weekly.ts`, so the Fitness screen and the feed sparkline agree on day and week boundaries. CTL and ATL are kept as floats. The result is memoised on the loads version and today's date.

### Backfill

`DetailService` gets `load(id, { priority, streamsOnly: true })`, which skips the detail request and keeps the shared in-flight map, and a `backfillStreams()` loop: take `repo.ridesLackingStreams(50)`, load each with `streamsOnly`, repeat until none are left. A 404 already becomes an empty stream set in `fetch`. On `budget_exhausted` or `rate_limited`, the loop stops and sets a timer for the error's `resetAt` plus the scheduler's 5-second slack, then restarts. On network or auth errors it stops and waits for the next `onSyncSuccess`. Other errors add the ride to an in-memory skip set for the session. `services.ts` chains it: `onSyncSuccess: () => detail.prefetch().then(() => detail.backfillStreams())`; a second call while one is running returns the running promise. *Alternative:* a separate `BackfillService`. Rejected: it would need its own in-flight tracking to avoid racing the ride screen, which `DetailService` already has.

Ride-screen loads use `interactive` priority, which the limiter doesn't refuse at 80 %, so opening a ride is never blocked by the backfill; the two share the in-flight entry if they hit the same ride.

### Multi-series charts

`plotChart` takes `series: Series | Series[]` with a colour per series. With several series, the y range spans all of them, and each is drawn on the same canvas in order (later series win shared cells, as the canvas already does). The form chart adds a zero line by drawing a dim horizontal series at 0 when the range crosses zero. *Alternative:* overlaying two `BrailleView`s. Rejected: Ink can't overlay rows, and merging cells afterwards would duplicate the canvas logic.

### Screen and navigation

`Screen` gains `{ kind: "fitness" }`. The feed's `useInput` handles `F` (and, like its other keys, is inactive while search or the filter panel has focus); `App` pushes the screen and `Esc` pops it, as for a ride. `src/screens/Fitness/Fitness.tsx` owns `range`, `cursorDay`, `totals` and one `useInput`, like `RideDetail`. The x axis is built from day numbers in the range, so `moveByColumns`, `columnOf` and `xTicks` from the Charts tab are reused unchanged with an `XAxis` whose `x` is day numbers and whose tick labels are short dates (`12 Nov`, `Nov`, `2026`, chosen by step size). Heights are given out like `chartLayout`: fitness chart first (minimum 4 rows), load chart (minimum 3), form chart (minimum 3, dropped second), totals (header plus at least 2 rows, dropped first). `FITNESS_KEYS` goes to the help overlay through `screenKeys`, as `RIDE_KEYS` does.

Live updates: the screen subscribes to `DetailService` (ride streams cached) and the load service (chunks recomputed), and the shell already re-reads rides on `sync.dataVersion`; any of these bumps a version that the memoised trend depends on. Notifications are coalesced to at most one re-render per 250 ms, so a fast backfill doesn't re-render per ride.

## Risks / Trade-offs

- **[Strava zones outrank `max_hr`]** Almost every athlete has Strava heart-rate zones cached, so `max_hr` will rarely be used, and Strava's default zone 4 is a percentage of max HR that may differ from a true LTHR. → The source is always shown on the sources line, and `lthr` in config overrides both. Swapping the order later only touches `effectiveLthr` and its spec scenarios.
- **[Mixed load methods]** Power TSS and hrTSS don't line up exactly, so a trend mixing indoor and outdoor rides is approximate. → Each ride's method is shown in the readout and counted on the sources line; calibration is deferred, as the proposal says.
- **[hrTSS rate table]** The hourly rates are an approximation of the common zone-based hrTSS tables, not a validated model. → They live in one constant with tests, so they are easy to tune; the screen labels all values as estimates.
- **[Backfill uses most of the background budget for days]** A large history keeps background usage near 80 % until it finishes. → Interactive requests are unaffected by the threshold, incremental syncs still run, and the backfill fetches only streams (one request per ride).
- **[Recompute after an FTP change]** Changing `ftp` invalidates every power load. → Indoor rides are usually a minority; recomputation is chunked and shown progressively.
- **[Clock and time zone]** "Today" is the machine's local date, but rides are dated in their own local time; travelling across time zones can put a ride on a day that looks off by one. → Matches Strava's own calendar, which also uses the ride's local time.

## Migration Plan

Migration 5 creates `ride_loads`; existing rides and caches are untouched and loads are computed on first use of the Fitness screen. The backfill starts after the next successful sync. Rollback is reverting the change: the extra table is ignored by older code, and the extra streams already fetched stay useful to the ride screen.
