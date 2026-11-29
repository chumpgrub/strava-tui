## 1. Braille canvas

- [x] 1.1 `src/render/braille.ts`: `BrailleCanvas` with dot bits in a `Uint8Array`, per-cell last-write-wins colour, `set` with out-of-bounds dots dropped, and `cells()`; tests for `⢀` at dot (1, 3), `⣿` for a full cell, a blank cell as a space, out-of-bounds dots, and row width
- [x] 1.2 `line` (integer Bresenham) and `fillDown`; tests for a continuous steep line (0,0)→(1,15), horizontal and vertical lines, and clipping at the edges
- [x] 1.3 `toRuns(cells, overlay?)`: merge adjacent cells with the same colour into runs, and render an overlay column as `inverse`; tests for run merging and the overlay column

## 2. Chart primitives

- [x] 2.1 `src/render/chart.ts` `plotChart`: per-dot-column min/max/first/last downsampling, line and area kinds, y mapping with a flat-series midline, and `fits: false` below 2 rows or under gutter + 4 columns; tests for a spike surviving a 10,000 → 60 column downsample, a flat series, and too narrow
- [x] 2.2 Gaps: nulls and `breakAfter` leave columns empty and aren't joined, and an all-null series reports `empty`; tests for a 30 s null stretch in watts and an all-null series
- [x] 2.3 Fixed 7-column gutter with right-aligned max and min labels from a caller formatter; test for `486 m` / `112 m`
- [x] 2.4 `xTicks` with nice steps (1/2/5 × 10ⁿ), at least one space between labels, and no label past the right edge; tests for 0–84 km at 40 columns and a 2-hour time axis giving `0:30` and `1:00`
- [x] 2.5 `src/render/palette.ts` series colours, and `src/components/BrailleView.tsx` rendering runs as truncated `<Text>` rows; an ink-testing-library test that rows are the expected width

## 3. Chart data

- [x] 3.1 Add `elevationInUnit` and `speedInUnit` to `src/format.ts` beside `distanceInUnit`, with tests for metric and imperial
- [x] 3.2 `src/screens/RideDetail/chartData.ts`: the distance axis (unit-converted, running max) and time axis (with `breakAfter` on gaps over `PAUSE_GAP_S`), plus series for elevation, speed, heart rate, power (indoor only) and cadence in that order, dropping missing or empty ones; tests for the outdoor ride with estimated watts (no power), the indoor ride without altitude, a 20-minute pause, and no distance stream (time only)
- [x] 3.3 Cursor helpers: `columnOf(index)`, `moveByColumns(index, n)` with clamping and skipping of empty columns by binary search, and `start`/`end`; tests for five `l` steps, stopping at the last column, and the same sample kept across axis toggle and resize

## 4. Charts tab

- [x] 4.1 Add `chartCursor` state (`{ index, axis }`, distance by default or time when there's no distance) to `RideDetail.tsx`, kept across tab switches. Wire `h`/`←`, `l`/`→`, `H`/`L`, `g`/`G` and `x` on the Charts tab only, with the muted "distance isn't available" note for `x` without a distance stream. Update `RIDE_KEYS`
- [x] 4.2 `src/screens/RideDetail/Charts.tsx`: loading and error states with `pending()`, the "no stream data to chart" note, the height budget (label + at least 3 rows per chart, remainder to the first chart), dropped charts with a "N charts hidden" note, plots memoised without the cursor, the inverse cursor column, and the x-axis row with ticks and `▲`
- [x] 4.3 Readout line: distance, `h:mm:ss`, and each charted value in configured units, with a muted `—` for null
- [x] 4.4 Replace the Charts `Placeholder` in `RideDetail.tsx` with `Charts`; the Map placeholder stays
- [x] 4.5 Screen tests (ink-testing-library, fake repo streams): an outdoor ride shows four charts and no power, an indoor ride shows power and no elevation, `x` redraws against time, cursor moves and readout values, the cursor kept after Segments → `3`, the short terminal hides two charts, loading, offline without streams, and a manual activity with empty streams

## 5. Overview elevation profile

- [x] 5.1 Pass `height` to `Overview` and render a 5-row altitude-against-distance area chart below the stats grid, shrinking to fit and omitted below 3 rows, or when altitude or distance is missing or streams are still loading
- [x] 5.2 Tests: the profile labelled `486 m` / `112 m` with metric units, and a trainer ride without altitude showing no profile and no note

## 6. Wrap-up

- [x] 6.1 Update the help overlay test for the new ride keys, and note in README that a font with braille glyphs is needed
- [x] 6.2 Run `npm run typecheck` and `npm test`, then check the Charts tab and the Overview by hand on an outdoor and an indoor ride at a few terminal sizes
