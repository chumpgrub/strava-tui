## 1. Config and thresholds

- [x] 1.1 `src/config.ts`: `lthr` (integer 100–220) and `max_hr` (integer 120–230), with the same validation errors as `ftp`; tests for both applied, out of range, and not an integer
- [x] 1.2 `src/analysis/ftp.ts`: `effectiveFtp` reports its source (config or Strava), and `effectiveLthr(configLthr, zones, configMaxHr)` returns `{ bpm, source }` or null, in the order config → Strava zone 4's lower bound (at least four zones) → 89 % of `max_hr`; tests for the four `ride-metrics` scenarios, and the existing FTP tests still pass

## 2. Ride load

- [x] 2.1 `src/analysis/load.ts`: the hrTSS rate table and `hrLoad(time, heartrate, lthr)` using `sampleDurations`; tests for an hour at threshold (100), the 30/30 mixed ride (78), each rate boundary, a 1,200-second pause not counted, and missing HR samples
- [x] 2.2 `rideLoad(...)` with the method order power → heart rate → estimate → none, power only indoors with ≥ 30 s of watts and a known FTP, and the estimate marked low confidence; tests for the indoor 200 W ride (64), indoor without FTP falling back to HR, outdoor with Strava power using HR, no streams (110, estimate), and no HR at all (none)

## 3. Store

- [x] 3.1 Migration 5: the `ride_loads` table (cascading on `activities`), and a test that an upgrade keeps rides with no loads cached
- [x] 3.2 `Repo`: `listRideLoads()` (summaries joined with cached loads and their inputs), `saveRideLoads(rows)` in one transaction, and `ridesLackingStreams(n)`; tests for reuse when inputs match, removal with the ride, and the rides-lacking-streams scenarios (empty streams not returned, newest first, limited)

## 4. Load service

- [x] 4.1 `src/fitness/loads.ts`: compare each ride's cached inputs with the current FTP, LTHR and `streams_fetched_at`, recompute only stale rides (reading streams just for them) in chunks of 50 per tick, save each chunk, and notify listeners; tests that an unchanged cache reads no streams, an FTP change recomputes only power rides, and arriving streams replace an estimate
- [x] 4.2 Wire the load service into `Services`, with FTP and LTHR from config, the cached athlete and zones

## 5. Trend

- [x] 5.1 `src/analysis/fitness.ts` `fitnessTrend(rides, today)`: daily load by the ride's local date from the first ride to today, CTL/ATL/TSB recursions as floats; tests for two rides in a day, the 23:30 local ride, a rest day, the first-ride values (2.38, 14.29, 0, then −11.90) and 200 days at 50
- [x] 5.2 `formLabel`, `fitnessChange` (7 days) and `rampRate` (28 days ÷ 4), with missing history as 0; tests for −18 Optimal, the 5 and −10 boundaries, −34 Overreaching, and the 54/51/46 case (+3, +2.0)
- [x] 5.3 `periodTotals(rides, range, "week" | "month")` with Monday weeks from `mondayOf`, calendar months, zero periods included, newest first; and method counts for a range; tests for the 3-ride week, an empty August, and the 4/6/2/0 counts

## 6. Background stream backfill

- [x] 6.1 `DetailService.load(id, { streamsOnly: true })`: fetch and save streams only, sharing the in-flight map with full loads; test that no detail request is sent and that an interactive open during it shares or follows it correctly
- [x] 6.2 `DetailService.backfillStreams()`: batches of `ridesLackingStreams(50)`, newest first, background priority; stop on `budget_exhausted`/`rate_limited` and restart at `resetAt` + 5 s; stop on network/auth until the next sync; skip other failures for the session; one run at a time; tests with fake timers for the daily-limit pause and resume, the 404 manual activity, and a failure skipped
- [x] 6.3 `services.ts`: run the backfill after the prefetch on each successful TUI sync, stop its timer on shutdown, and confirm `strava-tui sync` doesn't backfill (test)

## 7. Charts

- [x] 7.1 `plotChart` accepts several series with a colour each, sharing one y range, drawn in order; tests that two series share the range, later series win shared cells, and single-series output is unchanged (existing chart tests still pass)
- [x] 7.2 A dim zero line for charts whose range crosses zero; test that it is drawn for −20…+10 and not for 5…40

## 8. Fitness screen

- [x] 8.1 `src/screens/Fitness/fitnessData.ts`: the day `XAxis` for a range (6 weeks, 3 months, 1 year, all), short date tick labels chosen by step, and the readout entries for a day; tests for the range lengths and that cursor steps match `moveByColumns`
- [x] 8.2 `Fitness.tsx` layout: title with estimates note and range selector (active marked with brackets), summary cards, sources line (FTP and LTHR sources, method counts, backfill progress, LTHR-unknown note), readout, fitness/fatigue chart with a legend, form chart, load chart, shared x axis with the cursor, totals table
- [x] 8.3 Height budgeting: fitness chart ≥ 4 rows, load ≥ 3, form ≥ 3 (dropped second), totals header + 2 rows (dropped first), and the too-small note
- [x] 8.4 Keys in one `useInput`: `1`–`4`, `h`/`←`, `l`/`→`, `H`/`L`, `g`/`G`, `w`, `Esc`; the cursor keeps its date when the range changes and it's inside, otherwise moves to today; `FITNESS_KEYS` for the help overlay
- [x] 8.5 Missing-data states: no rides, no loads at all (the note naming FTP, `lthr`, `max_hr` and Strava zones), and live updates from the detail service, the load service and sync, coalesced to one re-render per 250 ms
- [x] 8.6 `app.tsx`: the `fitness` screen kind, pushed by `F` from the feed (inactive while search or filters have focus) and popped by `Esc`, with the Fitness help keys; `FEED_KEYS` lists `F`

## 9. Screen tests and checks

- [x] 9.1 Fitness screen tests (ink-testing-library, fixture rides with loads): open with `F` and back with `Esc` keeping the feed selection; opening sends no requests (offline works); summary cards and sources line; `3` shows 1 year and keeps the cursor's CTL; readout for a two-ride day and an estimated ride; `l` stops at today; `w` switches to months; help lists the keys
- [x] 9.2 Missing-data tests: no rides; no loads at all; LTHR unknown with power rides; a 24-row terminal drops the totals; a load change while open (streams cached in the background) updates the cards; backfill progress shown
- [x] 9.3 Feed test: `F` typed into the search box doesn't open the Fitness screen
- [x] 9.4 Run `npm test`, typecheck and the build
- [x] 9.5 Run `openspec validate add-fitness --strict`
