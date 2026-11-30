## 1. Store

- [x] 1.1 `Repo.segmentEfforts(segmentId)`: efforts joined with their ride's ID, name, sport type and trainer flag, ordered `start_date_local DESC, activity_id DESC, effort_index DESC`
- [x] 1.2 `Repo.ridesLackingDetail(n)` (all rides with `detail_fetched_at IS NULL`, newest first, limited) and `Repo.detailProgress()` (`{ fetched, total }`)
- [x] 1.3 Store tests: efforts across rides in order (A, B's second, B's first, C) with ride name and type; other segments left out; removed rides' efforts gone; rides without detail B then C and coverage 1 of 3; the limit of 50 out of 500

## 2. Detail backfill

- [x] 2.1 `DetailService.load`: a `detailOnly` option (`streams: false, refresh: false`)
- [x] 2.2 Rename `backfillStreams()` to `backfill()` and add the detail phase after the stream phase finds nothing: same batch loop, per-phase tried sets, shared skipped/resume/stopped/single-run handling; update `services.ts` and existing tests
- [x] 2.3 Backfill tests: detail fetched for older rides without streams requests; no detail until every ride has streams; budget pause and resume continuing from the newest ride lacking detail; a 404 removes the ride and the backfill continues; offline stops until the next sync; `strava-tui sync` backfills no detail

## 3. History data

- [x] 3.1 `src/screens/RideDetail/historyData.ts` `buildSegmentHistory(efforts, currentEffortId)`: rows newest first, fastest (earliest on ties, never one without a time), chart series in date order with x as day number plus the time of day, header from the current effort
- [x] 3.2 Data tests: newest-first order, fastest 4:32 among 5:10/4:32/4:50, a tie goes to the earliest, two efforts in one ride, a missing elapsed time shown and left out of the chart and the fastest, under two timed efforts gives no chart

## 4. History view

- [x] 4.1 `SegmentHistory.tsx`: header (name, distance in units, grade), summary line (count, fastest with date, `N rides not loaded yet` when any), chart with `dateTicks` axis row and `▲` at the selected effort, the effort table (marker `★`, date, ride, time, HR, power indoor only, badge) with width fitting and scrolling, and the one-effort note
- [x] 4.2 Height budget: the chart gets up to 8 rows and is dropped when it would leave fewer than three table rows
- [x] 4.3 Live updates: subscribe to the detail service, coalesce to 250 ms, re-read the efforts and the detail coverage, and keep the selection by effort ID
- [x] 4.4 `RideDetail`: `history` state; `Enter` on the Segments table opens it with the selected effort; while open, `Esc` closes it and `j`/`k`/`g`/`G` move its selection; a tab switch closes it; the Segments table selection is kept
- [x] 4.5 `RIDE_KEYS` lists `Enter` for segment history

## 5. Tests and checks

- [x] 5.1 Ride screen tests (ink-testing-library): `Enter` opens "Col de Test" history with the current ride's effort selected; `Esc` returns to the table with the same selection, and a second `Esc` goes to the feed; `3` then `4` shows the table; the `★` and `fastest` summary; indoor-only power; the coverage note and its absence; the one-effort note; a short terminal drops the chart; `j` moves the `▲` marker; offline open sends no request; a detail saved while open adds the effort and keeps the selection; help lists `Enter`
- [x] 5.2 Run `npm test`, typecheck and the build
- [x] 5.3 Run `openspec validate add-segment-history --strict`
