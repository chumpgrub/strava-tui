## 1. Config and API client

- [x] 1.1 Add the optional `ftp` key (integer, 50–1000) to `src/config.ts` with the actionable range error; tests for absent, valid and out-of-range values
- [x] 1.2 Add `DetailedActivity`, `DetailedSegmentEffort`, `Lap`, `StreamSet` and `AthleteZones` types to `src/api/types.ts` (only the fields used, plus an index signature)
- [x] 1.3 Add `getActivity(id)` (`include_all_efforts=true`), `getActivityStreams(id, keys)` (`key_by_type=true`) and `getZones()` to `StravaClient`; tests for query strings, priority pass-through and missing stream types

## 2. Local store

- [x] 2.1 Add migration 3 (detail columns, `streams`, `segment_efforts`, `laps`, `athlete_zones` with `ON DELETE CASCADE`); test the upgrade from v2 keeps rides and leaves detail empty
- [x] 2.2 Repo: `saveActivityDetail(id, detail)` that atomically writes the detail JSON and replaces efforts and laps; test replacement (12 → 14 efforts)
- [x] 2.3 Repo: `saveStreams(id, streams)` and a lazy per-type `readStream(id, type)` with gzip via `node:zlib`; record `streams_fetched_at` even when the set is empty; round-trip tests
- [x] 2.4 Repo: `getActivityDetail(id)` returning summary, parsed detail, efforts (in order) and laps, plus fetch timestamps
- [x] 2.5 Repo: `saveZones` / `getZones`, and `recentRidesLackingDetail(n)` (rides lacking detail among the n most recent); tests
- [x] 2.6 Tests: summary upsert does not clear detail columns, and `removeActivity` plus window reconciliation cascade to streams, efforts and laps

## 3. Ride metrics

- [x] 3.1 `src/analysis/ftp.ts`: `effectiveFtp(config, athlete)`; tests for override, Strava value and unknown
- [x] 3.2 `src/analysis/power.ts`: 1 s step-hold resampling (gaps over 30 s dropped), `normalizedPower`, `intensityFactor`, `tss`, `maxPower`; tests for steady 200 W / FTP 250 → IF 0.80, TSS 64; variable effort NP above average; under 30 s → unavailable
- [x] 3.3 `src/analysis/zones.ts`: `timeInZones`, `normalizeStravaZones`, `cogganZones`, and power-zone source selection (config FTP → Coggan; else Strava power zones; else Coggan from Strava FTP); tests for pause exclusion, boundary values and Z4 270–315 W at FTP 300
- [x] 3.4 `src/analysis/splits.ts`: interpolated distance splits with the 10% partial rule, elevation change and time-weighted HR; tests for 42.3 km metric, 20.05 mi imperial, and no altitude

## 4. Detail fetching and prefetch

- [x] 4.1 `src/sync/detail.ts` `DetailService.load(id, { priority, force })`: parallel detail and streams fetch, one atomic save, in-flight de-duplication, streams 404 → empty set, detail 404 → remove ride and bump the feed's data version; emits per-ride change events
- [x] 4.2 `needsFetch` / refresh rules (missing → fetch; started within 7 days and detail older than 1 h → background refresh; `force` always); keep cached detail on failure
- [x] 4.3 `DetailService.prefetch()`: rides lacking detail among the 20 most recent, sequential, background priority, stops on `budget_exhausted` and `rate_limited`, no restart while running
- [x] 4.4 Add an `onSyncSuccess` hook to `SyncScheduler` and wire prefetch to it in `src/services.ts` (TUI only; the `sync` command does not prefetch)
- [x] 4.5 Fetch and cache athlete zones alongside the athlete refresh in `useAthlete`, independently of athlete errors
- [x] 4.6 Tests with a fake client: two requests on first open, none on a cached old ride, refresh on a recent stale ride, de-duplication during prefetch, deletion on 404, and prefetch stopping at the budget

## 5. Ride detail screen

- [x] 5.1 Move the indoor predicate to a shared module used by the feed and the ride screen
- [x] 5.2 `useRideDetail(id)` hook: reads the cache, triggers `load` on mount, re-reads on `DetailService` events, and exposes loading and error state (offline, rate-limited with reset time, not signed in, server error, deleted)
- [x] 5.3 `src/screens/RideDetail/RideDetail.tsx`: header (name, date and time, sport type, icon, bike, device), tab bar with a non-colour active marker, keys `1`–`6`, `Tab`/`Shift+Tab`, `r` (refetch), `o`, `Esc`; export `RIDE_KEYS` for the help overlay
- [x] 5.4 `StatGrid` component and the Overview tab: summary stats immediately; indoor power, NP, max power, IF and TSS (est.); the no-FTP note; muted `—` for missing values; wrapped description
- [x] 5.5 Map and Charts placeholder tab components with a muted "not available yet" note
- [x] 5.6 Segments tab: ordered efforts table with PR, 2nd, 3rd and 🏆 rank badges, an effort and PR count summary, width-based column dropping and name truncation, scrolling selection, and an empty state
- [x] 5.7 `ZoneBars` component and Zones tab: HR section and indoor-only power section, with range, bar, time and percentage; notes for each missing-data reason
- [x] 5.8 Laps tab: lap table, a splits table titled by unit, the `s` toggle, scrolling selection, and the no-splits note
- [x] 5.9 Route `{ kind: "ride" }` in `src/app.tsx` to `RideDetail` and delete `RidePlaceholder.tsx`; the feed state is still restored on `Esc`

## 6. Screen tests and verification

- [x] 6.1 ink-testing-library tests: header before detail, tab switching and wrap, help overlay keys, return to feed with state preserved
- [x] 6.2 Tests for loading, offline, rate-limited, deleted-ride and cached-offline states
- [x] 6.3 Tests for outdoor vs indoor Overview (power hidden, no-FTP note), segment badges, zone rows and the laps/splits toggle, using fixture detail and streams for one outdoor and one virtual ride
- [x] 6.4 Run `npm test`, typecheck and lint; manually open an outdoor and an indoor ride against the real API and confirm the requests in the rate-limit counter (2 per first open)
