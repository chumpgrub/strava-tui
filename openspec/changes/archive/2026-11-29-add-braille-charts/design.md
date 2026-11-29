## Context

Milestone 3 left `src/screens/RideDetail/` with a tab framework. The Charts tab renders `Placeholder`. `useRideDetail` exposes `stream(type)`, which lazily gunzips one cached stream and memoises it per ride. `RideDetail.tsx` owns all keys through one `useInput` and passes `width` and `height` (terminal size minus chrome) to each tab. `common.tsx` has `pending()` for the loading and error states and `Muted`. `src/analysis/samples.ts` defines `PAUSE_GAP_S = 30`, which zones and NP already use for pauses. `src/render/` doesn't exist yet. PLAN.md reserves `braille.ts`, `chart.ts` and `map.ts` there.

## Goals / Non-Goals

**Goals:**
- A renderer in `src/render/` with no React or Ink imports, tested as plain strings, that milestone 5's map can use unchanged.
- Chart output is computed once per (streams, axis, size) and the cursor is overlaid at render time, so a keypress costs only a re-render, not a re-plot.
- One cursor model (a sample index) that charts use now and the map can follow later.

**Non-Goals:**
- No zoom or pan on charts. The x axis always covers the whole ride.
- No smoothing beyond Strava's `velocity_smooth`. Heart rate, power and cadence are plotted raw, and min/max per column shows their spread.
- No configurable colours. The palette is a constant until themes arrive (milestone 7).

## Decisions

### Canvas (`src/render/braille.ts`)

```ts
class BrailleCanvas {
  constructor(columns: number, rows: number)
  readonly dotWidth: number; readonly dotHeight: number   // columns*2, rows*4
  set(x: number, y: number, color?: string): void
  line(x0: number, y0: number, x1: number, y1: number, color?: string): void
  fillDown(x: number, y: number, color?: string): void  // y..dotHeight-1
  cells(): Cell[][]                                     // { ch, color? } per cell
}
```

- Storage is a `Uint8Array(columns*rows)` of dot bits plus a parallel `(string|undefined)[]` of colours. The bit for dot `(dx, dy)` within a cell follows the Unicode braille layout: `[[0x01,0x08],[0x02,0x10],[0x04,0x20],[0x40,0x80]][dy][dx]`. The character is `U+2800 + bits`, or a space when bits are 0.
- Out-of-range dots are dropped with a bounds check, not clamped, so lines that cross the edge are clipped rather than piled up on it.
- `line` uses integer Bresenham on rounded endpoints. Bresenham visits every major-axis step, which gives the "each dot touches the next" property in the spec without special-casing steep lines.
- Colour is per cell and the last write wins, as PLAN.md specifies for the map. Background highlighting is not stored in the canvas. The cursor is applied by the view layer (see below), so the canvas stays a pure output of the data.
- `toRuns(cells, overlay?)` (also in `braille.ts`) merges adjacent cells with the same colour and attributes into `{ text, color?, inverse? }` runs. An Ink row is then a handful of `<Text>` nodes, not one per cell.
- *Alternative:* the `drawille` npm package. Rejected because it has no per-cell colour and no types, and PLAN.md already plans an in-house canvas. The core is under 100 lines.

### Charts (`src/render/chart.ts`)

```ts
interface Series { x: Float64Array; y: (number|null)[]; breakAfter?: Uint8Array }  // breakAfter[i]: don't join i → i+1
plotChart(series, { columns, rows, gutter, kind: "line"|"area", color, xRange, formatY }):
  { fits: false } | { fits: true; empty: boolean; cells: Cell[][]; yMin: number; yMax: number }
xTicks(xRange, plotColumns, format): { col: number; label: string }[]
```

- **Downsampling:** each sample goes to dot column `round((x − x0) / (x1 − x0) × (dotWidth − 1))`. Per column it keeps `min`, `max`, `first` and `last` and whether a break or null fell inside it. That's one O(n) pass with no allocation per sample. A line chart draws `min..max` vertically in each column and joins the previous column's `last` to the current column's `first` unless a break separates them. An area chart calls `fillDown` from `max`. Empty columns (a sample-free stretch on the distance axis while stopped, or a pause) stay empty.
- **Y mapping:** `y = round((yMax − v) / (yMax − yMin) × (dotHeight − 1))`. When `yMax === yMin`, every value maps to `dotHeight / 2`.
- **Gutter:** a fixed 9 columns (8 characters plus a space, enough for labels such as `486 m`, `52 km/h`, `188 bpm` and `1,234 ft`), right-aligned, with the max on the top row and the min on the bottom row. It is a constant shared by every chart and the axis row so x positions line up.
- **Ticks:** a nice-number step (1, 2, 5 × 10ⁿ) chosen so that labels have at least one space between them. A label is dropped if it would run past the right edge.
- `plotChart` returns `fits: false` below 2 rows or `gutter + 4` columns, so callers decide what to show instead.

### X axes and breaks

`src/screens/RideDetail/chartData.ts` (pure, tested) builds the axes from cached streams:

- **Distance:** the `distance` stream converted to km or mi, with a running max applied so that occasional small GPS decreases don't fold the x axis back on itself. No breaks.
- **Time:** the `time` stream in seconds (Strava's `time` is elapsed seconds from the start). `breakAfter[i]` is set when `time[i+1] − time[i] > PAUSE_GAP_S`, the same rule as zones and NP.
- Series: `altitude` (m→ft), `velocity_smooth` (m/s→km/h or mph), `heartrate`, `watts` (only when `isIndoor`), and `cadence`. A series is dropped when the stream is missing or `plotChart` reports it empty.
- Unit conversion reuses `distanceInUnit` from `format.ts`. Small `elevationInUnit` and `speedInUnit` helpers are added beside it so axis labels and readouts match the stat formats.

### Cursor model

- `RideDetail` holds `chartCursor: { index: number; axis: "distance" | "time" }`, initialised to `{ index: 0, axis: "distance" }` (or `"time"` when there is no distance stream). The screen is keyed by ride ID, so opening another ride resets it.
- The cursor is a **stream sample index**, not a column. Toggling the axis or resizing keeps the same sample, which is what the spec requires. The map (milestone 5) will read `latlng[index]` from the same state.
- **Moving by columns:** `col(index)` is the cell that `plotChart` puts the sample's dot in (`round(xNorm × (2·plotColumns − 1)) >> 1`), so the cursor and ticks line up with the plot. `h`/`l` compute `col ± n`, clamped to `[0, plotColumns − 1]`, then binary-search the x array for the first sample in that column. If the column has no samples (a pause or a stop), the search continues in the direction of travel. `g`/`G` go to index 0 and the last index. Both axes are non-decreasing after the running-max step, so binary search is valid.
- **Overlay:** the plotted `cells` are memoised (`useMemo` on stream data, axis, units, width and height). At render time the cursor's cell column is passed to `toRuns` as an overlay, which renders that column with `inverse`. Inverse swaps foreground and background, so the cursor is visible on monochrome terminals and doesn't depend on colour. The axis row gets a `▲` under the cursor.
- **Readout:** a single `<Text>` above the charts: distance, `h:mm:ss`, then each charted value at `index`, using the same formatters, with a muted `—` for null.

### Layout

- Charts tab height budget: `height − 1 (readout) − 1 (x axis) − (1 if a hidden-charts note is needed)`. Each chart needs a label row plus at least 3 plot rows. `n = min(available charts, ⌊budget / 4⌋)`. Plot rows are `⌊budget / n⌋ − 1`, and any remainder goes to the first chart (elevation, when present). Charts beyond `n` are dropped from the bottom of the fixed order.
- Overview profile: `Overview` gains a `height` prop. The profile gets `min(5, height − gridRows − noteRows − 1)` rows, and is omitted below 3. It is drawn against distance with no cursor and no tick row, only the gutter labels. The description renders after it, as today.
- Colours (constants in `src/render/palette.ts`): elevation `#8a8f98`, speed `#4aa3df`, heart rate `#e5484d`, power `#f5a524`, cadence `#30a46c`, and Strava orange for the readout label. Area elevation is drawn first so that, if anything ever shares its cells, the line series is drawn on top.

### Ink view

`src/components/BrailleView.tsx` renders `Run[][]` as one `<Text>` per row containing nested `<Text color inverse>` runs, with `wrap="truncate"` so a width rounding error can never wrap a row. Rows are memoised by their run content.

### Keys

All keys stay in `RideDetail`'s single `useInput`. `g`/`G` already exist for tables, and on the Charts tab they move the cursor instead. `h`/`l`/`←`/`→`/`H`/`L`/`x` are active only on the Charts tab. `RIDE_KEYS` gains the new rows. `H`/`J`/`K`/`L` will mean pan on the Map tab in milestone 5, and that doesn't conflict because keys are dispatched per tab.

## Risks / Trade-offs

- [Terminal fonts without braille glyphs, or with braille as double width] → Ink measures width with `string-width`, which treats U+2800–U+28FF as width 1, as most terminals do. Rows are truncated, never wrapped. The README will note that a font with braille coverage is needed.
- [Last-write-wins colour hides a series where two overlap] → each chart has its own canvas. Overlap happens only on the Overview profile and the map, where it's intended.
- [Plotting a 14k-sample ride on every resize] → O(n) per chart, about 5 charts, which is negligible. The memo key excludes the cursor, so `h`/`l` never re-plot.
- [Distance x axis compresses stops, time axis stretches them] → that's inherent. `x` toggles between them, and the time axis shows pauses as gaps.
- [Strava's estimated `watts` stream on outdoor rides] → excluded with `isIndoor`, consistent with the Overview and Zones tabs.
- [`inverse` on a blank cell renders a solid block that hides the dots under it] → only the one cursor column is affected, and the readout shows the exact values there.

## Migration Plan

No data migration. Charts use streams already cached by milestone 3. Rides cached before streams were fetched get them through the existing lazy fetch on open.
