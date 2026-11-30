## 1. Setup

- [x] 1.1 Add `@mapbox/polyline` and `@types/mapbox__polyline` to `package.json`, and check that `tsup` bundles it into the CLI build
- [x] 1.2 Add `polyline?: string | null` to the `map` field of `DetailedActivity` in `src/api/types.ts`

## 2. Route geometry

- [x] 2.1 `src/render/map.ts` `routeFor({ latlng, detailPolyline, summaryPolyline })`: source precedence (first with at least 2 valid points), a NaN slot for each invalid point, and `matched` true only for the stream; tests for stream preferred, summary polyline before streams load, a `[0, 200]` point skipped, and no route
- [x] 2.2 Web Mercator projection to unit coordinates and the route bounding box; tests for known points (0°, 0° → 0.5, 0.5; the north is smaller y)
- [x] 2.3 Viewport functions: `fitted`, `zoomIn`/`zoomOut` (1×–64×, keeping the centre), `pan` by a quarter of the view, `clamp` so the view overlaps the bounding box, `reset`, `contains` and `centreOn`; tests for zoom keeping the centre, the zoom limits, and panning east stopping at the route

## 3. Drawing, colour and markers

- [x] 3.1 `drawRoute(route, { columns, rows, viewport, colour? })`: fit in dot space with a 1-dot margin and the same scale on both axes, lines between consecutive valid points, clipping, a single dot for a zero-extent route, `fits: false` under 4 columns or 2 rows, and a memo-friendly `project(i)` to a cell or null; tests for the 2:1 box on a 40×10 canvas (76×38 dots, centred), a due-north route on 80×10, an 8× zoom clipped without error, and too small
- [x] 3.2 `ROUTE_GRADIENT` (6 steps) in `src/render/palette.ts`, and `metricColouring(values, metric)` with 5th–95th percentile ends for speed, HR and power, fixed ±8 % for grade, clamped steps, and null when there are no values; tests for the 112–171 bpm case, the end steps, and an unavailable metric
- [x] 3.3 Per-line colour from the later point's value, the default foreground for missing values, and later laps winning shared cells; tests for a 5-minute HR gap left uncoloured, and polyline routes never coloured
- [x] 3.4 Start `▶`, finish `■` and loop `◆` marker cells written over the drawing, and dropped when off-view; tests for out-and-back and loop rides

## 4. Shared pieces

- [x] 4.1 `BrailleView`: add an optional `mark: { row, col, ch }` rendered inverse, alongside the column `overlay`; an ink-testing-library test that the row width doesn't change
- [x] 4.2 Move the Charts readout line into `src/screens/RideDetail/common.tsx` as a `Readout` component, and use it from `Charts.tsx` with no change in behaviour (the existing Charts tests still pass)
- [x] 4.3 In `RideDetail.tsx`, memoise the route (from `stream("latlng")`, `detail.map.polyline` and `summaryPolyline`), the available colour metrics (power only indoors) and their colourings on `data`, and pass them to the Map and Overview tabs

## 5. Map tab

- [x] 5.1 `src/screens/RideDetail/RouteMap.tsx`: the readout line, the map (`height − 2` rows, full width) drawn and memoised without the cursor, the cursor `mark` from `project(cursor)`, and the legend line (markers, `N×`, `colour: none · c to change` or the metric's name, low value, gradient and high value)
- [x] 5.2 Missing-data states: a polyline drawn at once with a legend note while streams load or after they fail (the reason and the `r` hint), `pending()` when there's no route yet, "Indoor ride — no route" and the outdoor "no GPS route" notes after streams are fetched, "colour needs the ride's streams" for unmatched routes, and a too-small note
- [x] 5.3 Map state in `RideDetail.tsx`: `colourMetric` (none by default) and `viewport: Viewport | null` (null means fitted), both reset when a ride opens and kept across tabs. Wire `c` (cycling over the available metrics), `+`/`=`/`-`/`0`, `H`/`J`/`K`/`L`, and `h`/`←`, `l`/`→`, `g`/`G` with the Charts tab's `moveByColumns` step and re-centring when the cursor leaves the view. Cursor keys do nothing when the route isn't matched
- [x] 5.4 Replace the Map `Placeholder` with `RouteMap`, delete `Placeholder.tsx` if nothing else uses it, and update `RIDE_KEYS` for the help overlay

## 6. Overview route map

- [x] 6.1 In `Overview.tsx`, at 100 columns or more with a route, show the grid at `width − mapCols − 1` and a fitted, uncoloured map with markers (`mapCols = min(40, floor(width / 3))`, as tall as the grid) to its right, omitted when the grid is under 4 rows; the profile and description stay full width

## 7. Screen tests and checks

- [x] 7.1 Map tab screen tests (ink-testing-library, fake repo streams): an outdoor ride with markers, `colour: none` and `1×`; `c` cycling speed → HR → grade → none and skipping HR without a heart-rate stream; the HR legend; `+` twice shows `4×`; `0` resets; `l` five times then `3` shows the chart cursor five columns in; re-centring at 16×; the trainer ride note; a Zwift `latlng` drawn; offline with a summary polyline; offline without a route; the polyline-only cursor doing nothing; resize keeping the zoom
- [x] 7.2 ride-detail tests: chart cursor at 30 km → `2` shows the marker there; HR colour and 4× kept after Overview → `2`; the help overlay lists the new keys
- [x] 7.3 Overview tests: a 120-column terminal shows a 40-column map beside the grid before streams load; 80 columns shows no map and no note
- [x] 7.4 Run `npm test`, typecheck and the build. Check the marker glyph widths by hand in Ghostty, Alacritty and Kitty, and switch to the ASCII fallback (`S`, `F`, `*`, `@`) if any misrender
- [x] 7.5 Run `openspec validate add-route-map --strict`
