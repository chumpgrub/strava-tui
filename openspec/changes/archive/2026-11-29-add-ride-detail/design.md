## Context

The feed (milestone 2) opens rides into `src/screens/RidePlaceholder.tsx`, which reads only the cached summary row. The store (`src/db/repo.ts`, migrations in `src/db/migrations.ts`, schema version 2) holds summaries, athlete, gear, sync state and API usage. `StravaClient.request()` already handles auth refresh, retries, typed errors and priority budgeting, so new endpoints are thin wrappers around it. `SyncScheduler` runs one summary sync at a time inside the TUI, and `SyncEngine` exposes `subscribe()` and a `dataVersion` counter that the feed uses to re-read the cache. Foreign keys are enabled on every connection, which this design relies on for cascading deletes.

## Goals / Non-Goals

**Goals:**
- One fetch path (`DetailService`) used by both the ride screen and the prefetch, so de-duplication, caching and 404 handling live in one place.
- Pure, separately tested analysis functions (`src/analysis/`) that milestone 6 (fitness) can reuse unchanged for TSS.
- A tab framework in `src/screens/RideDetail/` that milestones 4 and 5 fill in by replacing the Map and Charts placeholder components.

**Non-Goals:**
- No braille rendering, route map or elevation profile.
- No per-ride load storage (`daily_load`). TSS is computed when shown, not persisted. Milestone 6 owns persistence.
- No hrTSS or HR-based load on the Overview.

## Decisions

### Storage: migration 3

```sql
ALTER TABLE activities ADD COLUMN detail_json TEXT;
ALTER TABLE activities ADD COLUMN detail_fetched_at TEXT;
ALTER TABLE activities ADD COLUMN streams_fetched_at TEXT;

CREATE TABLE streams (
  activity_id INTEGER NOT NULL REFERENCES activities(id) ON DELETE CASCADE,
  type        TEXT NOT NULL,
  data        BLOB NOT NULL,          -- gzip(JSON.stringify(values))
  PRIMARY KEY (activity_id, type)
);
CREATE TABLE segment_efforts (
  id INTEGER PRIMARY KEY, activity_id INTEGER NOT NULL REFERENCES activities(id) ON DELETE CASCADE,
  segment_id INTEGER NOT NULL, name TEXT NOT NULL, effort_index INTEGER NOT NULL,
  start_index INTEGER, end_index INTEGER, distance_m REAL, elapsed_time_s INTEGER, moving_time_s INTEGER,
  avg_hr REAL, avg_watts REAL, pr_rank INTEGER, kom_rank INTEGER, start_date_local TEXT, raw_json TEXT NOT NULL
);
CREATE INDEX segment_efforts_activity ON segment_efforts (activity_id, effort_index);
CREATE INDEX segment_efforts_segment ON segment_efforts (segment_id, start_date_local);
CREATE TABLE laps (
  activity_id INTEGER NOT NULL REFERENCES activities(id) ON DELETE CASCADE, lap_index INTEGER NOT NULL,
  distance_m REAL, elapsed_time_s INTEGER, moving_time_s INTEGER, avg_speed_mps REAL,
  elevation_gain_m REAL, avg_hr REAL, avg_watts REAL, raw_json TEXT NOT NULL,
  PRIMARY KEY (activity_id, lap_index)
);
CREATE TABLE athlete_zones (
  id INTEGER PRIMARY KEY CHECK (id = 1), zones_json TEXT NOT NULL, fetched_at TEXT NOT NULL
);
```

- Detail JSON goes on the `activities` row rather than in a separate table, because PLAN.md already drafts it that way and it is always 1:1 with the ride.
- **Summary upserts must not clear detail columns.** The existing upsert writes an explicit column list, so the new columns are left alone. A repo test pins this.
- `ON DELETE CASCADE` handles "Detail removed with the ride" for both `removeActivity` and window reconciliation with no changes to those queries. Columns cannot gain a foreign key through `ALTER`, but these are new tables, so that's fine.
- **Effort IDs exceed 2^53** (about 3.5×10¹⁸ in real responses), so they cannot be an `INTEGER PRIMARY KEY` read back as a JS number, and `JSON.parse` would round them. Migration 4 rebuilds `segment_efforts` keyed by `(activity_id, effort_index)` with `id TEXT`, and the client's JSON reviver keeps any unsafe-integer `id` as its exact decimal string. Migration 4 also clears detail saved under v3 so it is refetched with its efforts.
- `segment_efforts_segment` exists now for milestone 7's segment history, which costs little to add.
- **Streams compression:** `node:zlib` `gzipSync` on the JSON array of each stream type. A 4-hour ride's latlng stream is about 400 KB as JSON and roughly 100 KB gzipped. *Alternative:* a typed-array binary encoding (smaller, faster), rejected for now because latlng is pairs and the JSON form is simpler to debug. `data` is opaque to SQL, so the encoding can change behind the repo later.
- `streams_fetched_at` is on the activity row so that "fetched, none available" is distinguishable from "never fetched" without a sentinel stream row.

### Fetching: `DetailService` (`src/sync/detail.ts`)

- `load(id, { priority, force })` returns a promise. It keeps an `inFlight: Map<id, Promise>` for de-duplication. Detail and streams are fetched in parallel (2 requests), then saved in one transaction: detail JSON, replacing the ride's efforts and laps, and replacing its streams.
- Streams request: `keys=time,distance,latlng,altitude,heartrate,watts,cadence,velocity_smooth,grade_smooth,moving&key_by_type=true`. A 404 on streams alone (seen for manual activities) is treated as "no streams". A 404 on detail removes the ride via `repo.removeActivity` and bumps the engine's `dataVersion` so the feed drops it.
- `needsFetch(ride, now)`: true when detail or streams were never fetched, or for "refresh" when the ride started within 7 days and `detail_fetched_at` is more than 1 hour old. The screen calls `load` with interactive priority for missing data. Refreshes also use interactive priority, because the user is waiting on that screen. Both are cheap (2 requests).
- It emits change events (`subscribe(listener)` with the ride ID) so a mounted screen re-reads the cache when a prefetch or refresh completes.
- **Prefetch:** `SyncScheduler` gets an `onSyncSuccess` hook. `DetailService.prefetch()` asks the repo for the rides lacking detail among the 20 most recent and calls `load(id, { priority: "background" })` sequentially. It stops on `budget_exhausted` or `rate_limited` and swallows other errors per ride, logging them only at debug level. A prefetch already running is not restarted. The CLI `sync` command doesn't wire the hook.
- *Alternative considered:* fold detail fetching into `SyncEngine`. Rejected, because the engine's paging, reconciliation and progress reporting are about summaries, and mixing in per-ride jobs would complicate the "one sync at a time" rule and the sync status shown in the status bar.

### Athlete zones

`useAthlete` already refreshes the athlete once on launch. It will also call `client.getZones()` and `repo.saveZones()`, independently, so a zones failure doesn't mark the athlete offline. Zones are read from the cache by the Zones tab.

### Analysis (`src/analysis/`)

- `power.ts`: `resample1s(time, values)` uses step-hold between samples, and gaps longer than 30 s are left out rather than filled with zeros. This matches how pauses are treated in zones and stops café stops from deflating NP. Then `normalizedPower()` (30-sample rolling mean, fourth-power mean, fourth root), `intensityFactor()` and `tss(movingTimeS, np, ftp)`. TSS uses the summary's `moving_time` as PLAN.md specifies.
- `zones.ts`: `timeInZones(time, values, bounds)` uses forward-difference dt with gaps longer than 30 s dropped, and returns seconds per zone. `cogganZones(ftp)` uses half-open zones with lower bounds at 55/75/90/105/120/150% of FTP, rounded to whole watts, so Z4 at FTP 300 is 270–315 W. `normalizeStravaZones()` maps Strava's `{min, max: -1}` form to half-open bounds.
- `splits.ts`: `distanceSplits(distance, time, { unitM, altitude?, heartrate? })` linearly interpolates the time, altitude and HR boundary at each multiple of `unitM`. A trailing partial split is kept only when it is at least 10% of `unitM`. Split time is moving time, as on Strava: intervals whose closing sample the `moving` stream marks as moving, or, for rides cached without that stream, all intervals of 30 s or less.
- `effectiveFtp(config, athlete)` lives in `src/analysis/ftp.ts`. It returns the config value, else Strava's FTP when positive, else `null`.
- *Splits alternative:* Strava's `splits_metric` and `splits_standard` fields. Rejected because they are not reliably present for rides, and computing locally gives the same behaviour for virtual rides and imperial units.

### Screen (`src/screens/RideDetail/`)

- `RideDetail.tsx` owns the active tab, the laps/splits toggle and per-table selection, plus the key handling. It reads `repo.getActivityDetail(id)` (summary, parsed detail, efforts, laps, stream accessor) through a `useRideDetail(id)` hook that subscribes to `DetailService` and kicks off `load` on mount.
- Streams are decoded lazily, per type, on first use by a tab, and memoized per ride, so opening the Overview of an outdoor ride never inflates the latlng stream.
- Tab components: `Overview`, `Placeholder` (Map and Charts), `Segments`, `Zones`, `Laps`. Tables reuse `src/components/Table.tsx` and the feed's column-dropping approach. New `StatGrid` and `ZoneBars` components go in `src/components/`.
- Indoor detection reuses the feed's predicate (`VirtualRide || trainer`), moved into `src/format.ts` or a shared `ride.ts` so both screens use one definition.
- `RIDE_KEYS` in the new module feeds the help overlay, as the placeholder's does today. `r` on this screen calls both `scheduler.manual()` (global, unchanged) and `detail.load(id, { force: true, priority: "interactive" })`. The app's global handler keeps doing the first, and the screen adds the second.

### Config

`ftp` is parsed in `src/config.ts` like `sync.interval_minutes`: an integer from 50 to 1000, with the existing actionable error on failure.

## Risks / Trade-offs

- [Large streams for long rides make the DB grow (about 100–200 KB per ride compressed, or 200–400 MB if every ride of a 2,000-ride history were eventually fetched by milestone 6's backfill)] → acceptable for a local cache. Per-type rows allow dropping latlng separately later if needed.
- [Opening a ride during heavy prefetch might queue behind a background request] → requests are concurrent at the HTTP level. Only the same ride is de-duplicated, and other rides fetch immediately.
- [Refetch of recent rides spends 2 requests each time a ride from the last 7 days is reopened after an hour] → bounded by user actions. The 1-hour floor stops repeated opens from spending more.
- [NP from step-hold resampling differs slightly from Strava's weighted average power] → expected, and TSS is labelled an estimate. Unit tests pin known values.
- [Strava zones payload shape varies (`custom_zones`, missing power zones)] → normalized in one function, and unit tests cover the missing-power and default-zones cases.

## Migration Plan

Migration 3 is additive: new nullable columns and new tables, with no data rewrite. Existing summaries stay valid and their detail is fetched lazily. There is no rollback path other than restoring the database, because an older build refuses a newer schema by design. Deleting `strava.db` and resyncing is the documented reset.
