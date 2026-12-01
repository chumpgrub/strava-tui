## Context

`SegmentHistory.tsx` draws the history chart with `plotChart(..., kind: "line")` on the braille canvas, using `HistoryChart` from `historyData.ts`: x is the effort's day plus its time of day, y is elapsed seconds, with a range padded by a day on each side. The selected effort is shown as an inverse column through `BrailleView`'s `overlay`, plus `AxisRow`'s `▲`. `historyLayout(height, timed)` splits the height into up to 8 chart rows plus an axis row, and leaves the chart out when fewer than three table rows would be left.

`RideDetail.tsx` owns the history state (`segmentId`, `fromEffortId`, `effortId`, `offset`). It resolves the table's scroll offset with `resolveOffset` from `feed/state.ts`, which keeps the selected row in view with as little scrolling as possible. The view gets `width - 2` cells, and `GUTTER` (9) is the shared y-label width.

See proposal.md for the motivation, and the delta spec for the required behaviour.

## Goals / Non-Goals

**Goals:**
- A small, pure bar renderer that can be tested without Ink.
- The chart's height scale, cap and window computed in pure functions, so the spec's scenarios can be unit-tested.
- Reuse what exists: `BrailleView` for rows of coloured cells, `AxisRow` for the marker that stays visible over a label, `resolveOffset` for the window.

**Non-Goals:**
- No change to `plotChart`, or to the Charts and Fitness screens.
- Not a general bar-chart component for other screens. It can become one later if another screen needs bars.

## Decisions

### Chart data: ordered efforts, not x/y

`HistoryChart` becomes:
- `bars`: the timed efforts, oldest first (`id`, `elapsedS`, `startDateLocal`), in the order the current chart already sorts them (date and time of day, so two efforts in one ride keep their order).
- `fastestId`: the same effort as `SegmentHistory.fastest`.
- `fastestS` and `slowS`: the ends of the scale, where `slowS = min(slowest elapsed, 1.5 × fastestS)`.
- `capped`: whether any effort is slower than `slowS`.

`effortX` stays to sort by, but `range` and the per-effort x values go. An effort without a date still has nowhere to go in "the order ridden", so it is left out of the chart as it is today. In practice the cache always has a date.

### Height scale

For `barRows` rows there are `L = 8 × barRows` levels. An effort's height in levels is:

```
t' = min(t, slowS)
h  = slowS == fastestS ? L : 1 + round((L − 1) × (slowS − t') / (slowS − fastestS))
```

This gives the fastest effort `L`, the slowest (and everything past the cap) 1, and everything else in between in order. It's a pure function `barHeight(t, chart, barRows)` in `historyData.ts`, so the scenarios ("4:32 / 4:40 / 4:50 / 20:00 clearly different heights", "equal times all reach the top") are unit tests.

Alternatives considered:
- Zero-based bars (height ∝ time): honest bar lengths, but 4:32 against 4:50 is about 60 against 64 levels, and the athlete couldn't tell them apart.
- Gap to the fastest (`+0:18`): the best effort would have no bar, the opposite of "clearly see my best".
- Cap at the 90th percentile: it adapts to the data, but it's harder to explain in a label and changes as efforts arrive. 1.5× the fastest is simple and fixed for a given best time.

### Renderer: block eighths in `src/render/bars.ts`

`barCells(heights, rows, colors?, width = 1)` returns `Cell[][]` (the braille module's `{ ch, color }` type), `rows` high and `n × (width + 1) − 1` wide: each bar is `width` columns, with a blank column after it. For row `r` (0 at the top), a bar of height `h` fills `clamp(h − 8 × (rows − 1 − r), 0, 8)` eighths, drawn with `" ▁▂▃▄▅▆▇█"[n]` across its columns.

**Bar width adapts to the bars in view.** `barWidth(n, plotColumns)` is the widest that fits `n` bars and their gaps, from 1 up to `MAX_BAR_WIDTH` (8). With a few efforts the bars are wide and use the space. Once the window is full they're one column, so the window's capacity (`ceil(plotColumns / 2)`) is unchanged. The `★` and `▲` go on the bar's middle column (left of middle for even widths), and the last date label ends at the last bar's right edge. Colours per bar come from a parallel array: the fastest bar in `ACCENT`, the rest in the default colour.

The output is the same cell grid `BrailleView` already renders, gutter included, so no new Ink component is needed. `BrailleView` doesn't care that the characters aren't braille. Its `overlay` isn't used here, since the `▲` on the axis row marks the selection.

Alternatives considered:
- A `"bars"` kind in `plotChart`: `plotChart` fits a series to the braille dot grid (2×4 per cell). Bars that share a cell share its colour, and you get 4 levels per row instead of 8. The two models don't mix well.
- One bar per cell with no gap: twice as many bars fit, but neighbouring full blocks merge into a solid block, and efforts can't be told apart.

### Rows: `★`, bars, axis

The chart is a `★` row, then the bar rows, then the axis row. `historyLayout` keeps its limits, and its `chartRows` now counts the `★` row: up to 8 rows (1 `★` + 7 bar rows = 56 levels) plus the axis, and at least 3 (1 `★` + 2 bar rows = 16 levels). So the chart is left out at the same heights as today, and the table keeps the same rows.

The `★` row has an `ACCENT` `★` at the fastest bar's column when it's in view, and nothing in its gutter. The bar rows' gutter labels `formatY(fastestS)` on the top bar row and `duration(slowS)` (plus `+` when `capped`) on the bottom one, right-aligned in `GUTTER` like `plotChart`'s labels.

### Window: offset counted from the newest bar

The window holds `capacity = ceil(plotColumns / 2)` bars. Its position is kept in the history state as `chartOffset`: **the number of bars hidden to the right of the window** (newer than it), not to the left. `RideDetail` resolves it with `resolveOffset` on the reversed index (`bars.length − 1 − selectedBar`), the same way it resolves the table's offset, whenever the selection moves. When the selected effort has no bar, it keeps the old offset. A new history starts at `chartOffset: 0` (the newest bars), and the resolve then brings the selected bar into view.

Why count from the right: the background detail backfill mostly adds **older** rides, which go in at the left. With an offset counted from the left, each one would shift every bar in view one place right while the athlete is looking at it. Counted from the right, the newer end stays fixed and the bars in view don't move unless the selection forces them to. This also lines up with the table, which is newest first and scrolls from the top.

The visible slice and the selected bar's column are computed in a pure helper (`chartWindow(chart, selectedId, chartOffset, capacity)`), which is tested directly.

### Axis row

`axisRow` (from `render/chart.ts`) takes `Tick`s. Two ticks are passed: the first bar's date at column 0, and the last bar's date right-aligned so it ends at that bar's column. The second is left out if it would come within one space of the first. Dates use `rideDate(startDateLocal, now)`, the same format as the table's Date column. `AxisRow` draws the `▲` at the selected bar's column, and when that column holds a label character, it shows it in inverse, so the marker never disappears (the spec's "stays visible when it falls on a date label").

## Risks / Trade-offs

- **[Heights aren't proportional to time]** A bar half as tall isn't twice as slow. → The y labels show the real times at each end, the table has the exact values, and the athlete chose "tell them apart" over strict proportions.
- **[The cap hides how slow an outlier was]** → The `+` on the bottom label says some efforts were cut off, and the table still shows their real times.
- **[Narrow terminals show few bars]** At 60 columns about 25 bars fit. → The window follows the selection, so every effort can still be reached with `j`/`k`/`g`/`G`.
- **[First block-character chart]** The project's charts have all been braille. → It's limited to `render/bars.ts` and reuses the `Cell` type and `BrailleView`, so the rest of the rendering code isn't affected.
- **[A new fastest effort rescales everything]** When a backfilled effort beats the best, every bar's height changes. → That's correct: the scale is defined by the best effort, and the `★` moves with it.

## Migration Plan

None: no stored state. The window offset only lasts while the history is open. Rollback is reverting the change.
