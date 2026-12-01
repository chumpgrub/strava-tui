## 1. Map rendering

- [x] 1.1 `src/render/palette.ts`: add `ROUTE_DIM`, a muted colour for the route around a highlighted segment.
- [x] 1.2 `src/render/map.ts`: add `framing(route, from, to, size)`, which returns a `Viewport` for the bounding box of the valid points `from..to`, padded on every side by `max(extent, 500 m at the segment's latitude)` and fitted to `size` (see design).
- [x] 1.3 `src/render/map.ts`: add the `highlight: { from, to, color, dim }` option to `drawRoute`. It draws the whole route in `dim`, then `from..to` in `color` on top, puts `▶`/`■` (or `◆` when they share a cell) on the first and last valid points of the range in place of the route's ends, and ignores `colour`. Without `highlight`, `drawRoute` is unchanged.
- [x] 1.4 `test/map.test.ts`:
  - framing: a segment in the middle of a long route is in view and the route's ends are not; the padding is at least the segment's larger dimension; a 300 m segment gets at least 500 m on each side; a north-south segment gets as much padding east and west as north and south
  - highlight: segment cells take the highlight colour and others the dim colour; the segment wins a cell it shares with the route; the markers are at the segment's ends, and the route's own start and finish aren't marked; a loop segment gets one `◆`; an invalid `from` sample moves the start marker to the next valid one
  - the existing `drawRoute` tests pass unchanged

## 2. Segment slice

- [x] 2.1 `src/screens/RideDetail/segmentTrack.ts`: `segmentTrack(effort, streamsFetched, read)` returns `uncached`, `unplaced` (indices missing, `start > end`, or past the end of the stream), or `ok` with `route` (from `latlng`, or null), `from` and `to`.
- [x] 2.2 `useSegmentTrack(repo, detail, effort)`: memoized on the effort's ID and a version that's bumped only when the detail service reports the effort's `activityId`.
- [x] 2.3 `test/segmentTrack.test.ts`:
  - uncached streams give `uncached`, and no stream is read
  - missing indices, `start > end` and `end` past the stream give `unplaced`
  - an outdoor ride gives a route matched to the samples and a profile starting at distance 0
  - no `latlng` gives a null route with a profile; no `altitude` gives a route with a null profile
  - only the three streams are read

## 2b. Segment profile

- [x] 2b.1 `src/render/chart.ts`: add an optional `minYSpan` to `plotChart`, which raises `yMax` to `yMin + minYSpan` when the range is smaller. Other charts don't pass it.
- [x] 2b.2 Take the profile out of `segmentTrack`, which then reads only `latlng`, and add `segmentProfile(efforts, read)`: rank efforts by `(end − start + 1) / distance_m` (newest first on ties), and read `altitude` and `distance` down the ranking until one gives two usable samples. Return `x` from 0 and `y` relative to the start altitude, or null.
- [x] 2b.3 `useSegmentProfile(repo, efforts)`, memoized on the efforts array.
- [x] 2b.4 Tests: `minYSpan` widens a flat series and leaves a wide one alone; the densest effort wins, the newest on a tie; an effort without altitude is skipped for the next; y starts at 0 and can go negative; null when no effort has the data; `segmentTrack` reads only `latlng`.
- [x] 2b.5 The panel: the profile comes from `useSegmentProfile` and stays as the selection moves, labelled `+N m` at the top and the lowest value at the bottom, with `minYSpan` of 10 m in display units. The "no elevation data" note is for the segment, and the "can't show" note replaces only the map.
- [x] 2b.6 Screen tests: the profile doesn't change on `j` to another ride, while the map does; the `+N m` label; a ride without cached streams still shows the profile from another effort; a segment with no altitude anywhere shows the note above the map.

## 3. History view

- [x] 3.1 `src/screens/RideDetail/SegmentHistory.tsx`: add `panelLayout(width, rows)`. The panel is `min(40, max(24, floor(width / 3)))` columns, shown only when 50 columns are left beside it after a one-column gap. It takes the rows below the summary: the profile gets `clamp(round(rows / 4), 3, 5)` and the map the rest (at least 6); the profile is dropped below 9 rows and the panel below 6.
- [x] 3.2 Lay out the history as the header and summary, then a row with the chart and table on the left (at the left width) and the panel on the right. The chart, its window and the table's `fitColumns` use the left width.
- [x] 3.3 The panel: the profile with `plotChart(..., kind: "area")` in `SERIES_COLORS.elevation`, with a gutter as wide as its labels (`elevation(v, units)`), then the map from `drawRoute` with `framing` and `highlight` (`ACCENT` on `ROUTE_DIM`), through `BrailleView`. Show muted notes in place of a missing part: "No GPS route for this ride", "No elevation data for this ride", or one "Can't show the segment for this ride" for `uncached`/`unplaced`.
- [x] 3.4 `src/screens/RideDetail/RideDetail.tsx`: compute the chart capacity from the left width through `panelLayout`, so the window and the drawn chart agree, and pass what `useSegmentTrack` needs for the selected effort.

## 4. Tests

- [x] 4.1 `test/segmentHistoryScreen.test.tsx`:
  - at 100 columns the panel is on the right, with a profile and a map containing `▶` and `■`; the table is narrower than without it
  - `j` to an effort from another ride changes the map and the profile
  - `+`, `-`, `←` and `→` don't change the panel (`↑`/`↓` move the selection, so the panel follows it)
  - a ride without GPS shows the profile and the no-GPS note; a ride without cached streams shows the "can't show" note and sends no request
  - streams saved for the selected ride while open replace the note with the map, without a key press
  - at 70 columns there's no panel, and the chart and table use the full width
  - a single effort shows the panel next to the chart note
  - the existing history tests still pass (adjusting only for the narrower left column)
- [x] 4.2 `test/historyData.test.ts` / layout: `panelLayout` widths at 76, 96 and 120, and the rows at which the profile and then the panel are dropped.

## 4b. Frames

- [x] 4b.1 A `Frame` component in `SegmentHistory.tsx`: a rounded, dimmed grey border with the title set into its top edge, drawn as text over a `Box` with `borderTop={false}`.
- [x] 4b.2 Frame the chart and table (`Efforts`), the profile (`Elevation`) and the map (`Map`). Size the chart, table and `historyLayout` to the inside of the `Efforts` frame, in `SegmentHistory` and in `RideDetail`'s chart window and scroll offset. `panelLayout` returns the rows inside the panel's borders.
- [x] 4b.3 `fitColumns` counts the `›` marker in the width it's given, so the selected row's highlight stays inside the history's border, and the Segments and Laps tables stop spilling into the screen margin. `test/dataTable.test.ts` pins it.
- [x] 4b.4 Tests: `panelLayout` rows and thresholds with the borders, and the 70-column table width.

## 5. Checks

- [x] 5.1 Check the Map tab and the Overview by eye (`npm run dev`), and in their tests, to confirm they're unchanged.
- [x] 5.2 Run `npm test`, `npm run typecheck` and `npm run build`.
- [x] 5.3 Run `openspec validate segment-history-map --strict`.
