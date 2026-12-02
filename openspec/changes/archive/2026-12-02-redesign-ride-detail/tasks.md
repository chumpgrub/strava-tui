## 1. Shared pieces

- [x] 1.1 Add an optional `muted` flag to `Tile` and render it dimmed in `Tiles`; add an optional `bare` prop to `Tiles` passed to its `Frame`
- [x] 1.2 Add a five-step zone colour ramp to `render/palette.ts`
- [x] 1.3 Add `ZoneStrip`: a proportional one-row bar (largest-remainder widths, ≥1 cell per zone with time) plus a `Z1 8%  Z2 31% …` label row; unit-test the widths
- [x] 1.4 Add `wrapLines(text, width)` (word wrap, hard-break long words) with tests

## 2. Overview

- [x] 2.1 Add `overviewLayout` (pure): framed/bare, left width, route frame size, elevation rows (5→3→0), highlight rows, notes rows, allocated in the spec's order; unit-test the steps (wide/narrow, short/very short, no route, no profile, no highlights, no description)
- [x] 2.2 Build the tiles (outdoor: distance, moving time, elevation, avg speed, relative effort; indoor: distance, moving time, elevation, NP, IF, TSS est.) and the Details stats (elapsed, stopped, max speed, avg/max HR, calories; indoor adds avg speed, relative effort, avg/max power), with `—`/`…` muted
- [x] 2.3 Render the Details frame with the stat grid, the FTP note (indoor, no FTP) and the zone strip when HR stream and zones exist
- [x] 2.4 Render the Route frame beside the left column at its full height (≤42 wide, ≥100 screen columns, ≥4 inner rows)
- [x] 2.5 Render the Elevation frame titled `Elevation · ↑ <gain> · <min>–<max>` with the profile at the allocated rows
- [x] 2.6 Render the Highlights frame from badged efforts (badge, truncated name, time), with PR/top-10 counts in the title and a "N more on the Segments tab" row on overflow
- [x] 2.7 Render the Notes frame from `wrapLines`, cut off with `…` at its last row
- [x] 2.8 Pass the zones and FTP the Overview needs from `RideDetail`; switch every frame to `bare` when the layout says so

## 3. Other tabs

- [x] 3.1 Segments: frame titled `Segments · N · M PRs`, drop the count line, set `SEGMENT_OVERHEAD` for the frame, fit the table to the inner width
- [x] 3.2 Laps: frame titled `Laps · N · s splits` / `Splits (km) · N · s laps`, drop the header line, update `LAPS_OVERHEAD`
- [x] 3.3 Map: frame titled `Map · <zoom>×[ · <metric>]`, readout and legend inside, legend without zoom; `mapSize` uses the inner size and `RideDetail` uses it for pan/clamp
- [x] 3.4 Charts: add a framed mode to `chartLayout`; draw one frame per series when it fits, else today's unframed layout; plot at `width − FRAME` in both; pad the axis row when framed; update `RideDetail`'s cursor step to `width − FRAME − GUTTER` for Charts and Map
- [x] 3.5 Zones: frame each section; side by side at ≥100 screen columns when both are shown; notes inside the frames
- [x] 3.6 Zones: fall back to unframed sections (title line, blank line between) when the stacked frames don't fit the tab height; test it at 80×24
- [x] 3.7 Highlights: count PRs as PR rank 1 only, matching the Segments title; update the tests

## 4. Tests and checks

- [x] 4.1 Update `rideDetail`, `chartsTab`, `mapTab` and segment tests for the new titles and layout; add Overview render tests for outdoor, indoor, no-route, highlights and short-terminal cases
- [x] 4.2 Run typecheck, lint and the full test suite
- [x] 4.3 Run the app against the local cache and check each tab at 80×24, 120×40 and 200×60
