## 1. Layout

- [x] 1.1 In `overviewLayout.ts`, add a `stripGap` option to `attempt` (one more Details row when there's a zone strip) and return `stripGap` in `OverviewLayout`
- [x] 1.2 In `overviewLayout`, try framed with the gap first, and keep it only when the profile is at least 5 rows and Highlights and Notes are whole; otherwise framed without the gap, then bare (never a gap)
- [x] 1.3 At the end of `attempt`, when everything is whole and a profile is shown, grow the profile by the spare rows up to `PROFILE_MAX_ROWS = 12`
- [x] 1.4 In `Overview.tsx`, draw one blank line above the zone strip when `layout.stripGap` is set

## 2. Tests and checks

- [x] 2.1 Update `test/overviewLayout.test.ts`: fix the stale 120×40 base height (31 → 30) and its expected values; add cases for the gap shown and dropped, growth, the 12-row cap, no growth while anything is cut, no growth without a profile, and the shrink order (extra rows, then gap, then Notes)
- [x] 2.2 Add render tests in `test/rideDetail.test.tsx` for the spec's new scenarios: blank line above the strip and Route as tall as Ride and Details at 120×40; no blank line and a 3-row profile at 80×24; a taller profile with room to spare
- [x] 2.3 Recheck the existing short-terminal tests in `test/rideDetail.test.tsx` (and any in `chartsTab`) against the new shrink order; adjust sizes so each still tests the step it's named after
- [x] 2.4 Run typecheck, lint and the full test suite
- [x] 2.5 Run the app against the local cache and check the Overview at 80×24, 120×40 and a tall terminal (e.g. 120×60) for an outdoor and an indoor ride
