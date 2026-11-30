## Context

Milestone 4 added `src/render/braille.ts` (a `BrailleCanvas` with `set`, `line`, `fillDown` and `cells()`, colour where the last write wins) and `src/render/chart.ts`. `BrailleView` renders cell rows with an optional inverse *column* overlay, which is the chart cursor. `RideDetail.tsx` owns every key in one `useInput` and keeps the cursor as `{ index, axis }`, where `index` is a stream sample index. Cursor steps come from `moveByColumns(ax, index, n, plotColumns)` in `chartData.ts`, with `plotColumns = width − GUTTER`. `buildChartData` already builds the readout (`readoutAt`). `useRideDetail` exposes `stream(type)` and `data.detail` (the cached `DetailedActivity` JSON). The cached summary includes `summaryPolyline`. `latlng` and `grade_smooth` are in `STREAM_TYPES` and are already fetched and cached. `@mapbox/polyline` is named in the tech stack but is not yet in `package.json`.

## Goals / Non-Goals

**Goals:**
- `src/render/map.ts` is pure (no React or Ink) and is tested as plain strings, like `chart.ts`.
- The expensive work is split by what invalidates it: projection is done per route, drawing per (size, zoom, centre, metric), and the cursor and markers are overlaid at render time. A cursor keypress re-renders without re-plotting.
- The cursor model doesn't change. The map reads the same `cursor.index` the charts use.

**Non-Goals:**
- No geographic accuracy beyond Web Mercator at ride scale. There's no scale bar or north arrow, because north is always up.
- No zoom anchored to the cursor or the mouse. Zoom keeps the view centre, which is the simplest behaviour to predict.
- No per-segment highlighting, and no tiles.

## Decisions

### Route source and decoding

`routeFor({ latlng, detailPolyline, summaryPolyline })` returns `{ points: Float64Array (x,y pairs, NaN for invalid), matched: boolean } | null`. It tries each source in order and keeps the first with ≥ 2 valid points. The `latlng` stream keeps one slot per sample (invalid points become NaN), so `points[i]` is sample `i`. That alignment is what lets the cursor and colouring work with no index map. Polylines are decoded with `@mapbox/polyline`, as the stack already plans. *Alternative:* an in-house decoder is about 20 lines, but the dependency is tiny, well tested and already planned. Add `map?: { id?: string; summary_polyline?: string | null; polyline?: string | null }` to the `DetailedActivity` type.

### Projection and fit in dot space

Web Mercator to unit coordinates: `x = (lon + 180) / 360`, `y = (1 − ln(tan φ + sec φ) / π) / 2`. A braille dot is half a cell wide and a quarter of a cell tall, and terminal cells are about 1:2, so dots are close to square. Fitting therefore uses one scale for both axes in dot space, with no aspect fudge factor. *Alternative:* a configurable cell aspect ratio. Rejected for now; it can be added with themes if some fonts look squashed.

The fitted scale `s0 = min((dotW − 2) / bboxW, (dotH − 2) / bboxH)` (1-dot margin) is recomputed from the canvas size on every draw, and the view is `scale = s0 × zoom` around `centre` (unit coordinates). Storing the centre in unit coordinates, not dots, is what keeps the view stable across resizes. A route with zero extent uses a scale of 1 and is drawn as one dot at the centre.

### Viewport as a plain value

```ts
interface Viewport { zoom: 1|2|4|8|16|32|64; centre: [number, number] } // unit coords
zoomIn / zoomOut / pan(dir) / reset / contains(pt, size) / centreOn(pt) / clamp(bbox, size)
```
These are pure functions on `{ viewport, bbox, size }`. `RideDetail` keeps one `Viewport | null` per ride, where null means fitted (1×, bbox centre). That way `0` and opening a ride both just set null, and the fitted view follows the route when it is upgraded from polyline to stream. Clamping keeps the centre within `bbox` expanded by half the view, so some of the route is always visible.

### Drawing and colouring

`drawRoute(route, { columns, rows, viewport, colour? })` → `{ fits, cells, project(i) → cell | null }`. It draws a `canvas.line` between each pair of consecutive valid points, in ride order, so later laps win a shared cell, as the canvas already does. The per-segment colour comes from `colour.steps[stepOf(value[i+1])]`.

`metricColouring(stream, metric)` → `{ values, low, high, step(v) } | null`. The low and high ends are the 5th and 95th percentiles for speed, HR and power (computed with a sorted copy, O(n log n), once per ride and metric), so one sprint or HR dropout doesn't flatten the gradient. Grade uses a fixed ±8 % range because percentiles would make a flat ride look mountainous. The 6-step gradient goes in `palette.ts` as `ROUTE_GRADIENT` (blue → green → yellow → orange → red), with one constant shared by every metric. *Alternative:* a diverging palette for grade. Deferred to themes, because one gradient keeps the legend simple.

Polyline routes are drawn uncoloured, because their points aren't samples.

### Markers and the cursor overlay

The start (`▶`), finish (`■`) and loop (`◆`) markers are written into the cell array after drawing, as glyph cells, with colour as a hint only. The cursor can't be baked in, or every keypress would re-plot. Instead, `BrailleView` gets an optional `mark?: { row, col, ch }` overlay rendered inverse, alongside the existing column `overlay`. `Row` already merges runs, so the mark simply splits one run. `project(i)` (memoised with the drawing) maps the cursor sample to its cell. It returns null when the sample is invalid or off-view.

### Map tab and keys

`RouteMap.tsx` takes `{ route, colouring, viewport, cursor, readout, legend state, width, height }` and lays out three parts: the readout line (reusing the Charts readout component, moved into `common.tsx`), the map (`height − 2` rows, full `width`) and the legend line. In `RideDetail.tsx`, a `tab === "Map"` branch handles `c`, `+`/`=`/`-`/`0`, `H`/`J`/`K`/`L` and the cursor keys. `h`/`l` call `moveByColumns(axisFor(chart, cursor.axis), …, width − GUTTER)`, the same as the Charts tab, so the steps match. After a cursor move, if `!contains(project(index))`, the handler sets `viewport = centreOn(point)`. The colour metric cycles over `availableMetrics(route, streams, indoor)`.

The route, its projection and the colourings are `useMemo`'d in `RideDetail` on `data` (like `chart`), and passed to both the Map tab and the Overview.

### Overview route map

The Overview splits into a row when `width ≥ 100` and a route exists: `mapCols = min(40, floor(width / 3))`, and the grid gets `width − mapCols − 1`. `statGridRows(stats.length, gridWidth)` gives the height, and the map is drawn at fitted 1×, uncoloured, without a cursor. The profile and description stay full width below.

## Risks / Trade-offs

- **[Polyline vs stream shape change]** When streams arrive, the route can shift by a dot or so, because the summary polyline is simplified. → Acceptable. The fitted view is recomputed, and an explicit viewport is kept in unit coordinates, so it stays geographically put.
- **[Dense overlapping routes]** Criteriums and repeated laps fill cells solidly, and colour shows only the last lap. → This matches the canvas's last-write-wins rule in the spec. Zoom helps.
- **[Glyph width]** `▶`, `■`, `◆` and `●` are East Asian ambiguous width in some fonts and could render 2 cells wide, which shifts the row. → Every row is passed through `wrap="truncate"`, as now. Test in Ghostty, Alacritty and Kitty, and fall back to ASCII (`S`, `F`, `*`, `@`) if any of them misrender.
- **[Zwift virtual routes]** Watopia's coordinates are real-world (in the Pacific), so they project fine. Other worlds use offset real coordinates. → They are drawn as routes. No special-casing.
- **[Privacy zones]** Strava's polylines for the owner may still include privacy-zone sections. Nothing to do; the app only shows the owner their own data.

## Migration Plan

No data migration. The streams and polylines are already cached. Adding `@mapbox/polyline` is the only dependency change. Rollback is reverting the change, after which the Map tab shows the placeholder again.

## Open Questions

- Whether the fallback ASCII markers will be needed. This depends on testing in the terminals above and doesn't change the specs' "recognisable without colour" rule.
