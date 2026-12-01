## Why

The segment history's line chart is hard to read. It joins efforts that can be months apart, which suggests a trend that isn't there. Efforts ridden close together pile up in one or two columns. The y axis runs from the fastest to the slowest time, so small differences look big. The athlete wants to tell each effort apart and see their best one at a glance, and doesn't need the time between rides.

## What Changes

- **Bars, not a line:** the history chart becomes a vertical bar chart drawn with block characters (`▁▂▃▄▅▆▇█`), one bar per timed effort, in date order with the oldest on the left. Bars are evenly spaced: the time between efforts is not shown.
- **Taller is faster:** a bar's height shows how much faster the effort was than the slowest one on the chart. The fastest effort is the tallest bar, and a `★` above it matches the `★` in the table. The y axis is labelled with the fastest time at the top and the slowest at the bottom. Every effort gets at least a minimal bar.
- **Outliers capped:** the scale stops at 1.5× the fastest time. Slower efforts (a stop on the segment, say) are drawn as the minimal bar, and the bottom label shows the cap followed by `+`, e.g. `6:48+`. The table still shows their real times.
- **Window that follows the selection:** when there are more efforts than fit in the width, the chart shows a window of them and scrolls to keep the selected effort's bar in view, the way the table scrolls.
- **Selection marker:** the selected effort is marked with `▲` under its bar, on the axis row. The axis row labels the dates of the first and last bars in view.
- **BREAKING (UI only):** the line chart and its date axis are gone. The chart no longer places efforts by date.

Out of scope: grouping efforts by week or month; showing the time between efforts; changing the effort table, the summary line, coverage, or live updates; using bars elsewhere in the app.

## Capabilities

### New Capabilities
<!-- none -->

### Modified Capabilities
- `segment-history`: "History chart" is rewritten for the bar chart (ordering, height scale, cap, `★` and `▲` markers, window, axis labels). "History contents" rewords item 3 so it no longer says "over date".

## Impact

- **Code:**
  - `src/render/`: a new block-character bar renderer, separate from the braille `plotChart`.
  - `src/screens/RideDetail/historyData.ts`: the chart data becomes an ordered list of timed efforts with the fastest time and cap, not x/y on a date axis.
  - `src/screens/RideDetail/SegmentHistory.tsx`: the chart block, the `★` row, the axis row and `historyLayout`.
  - `src/screens/RideDetail/RideDetail.tsx`: the history state keeps a chart window offset next to the table offset.
- **Tests:** `test/historyData.test.ts`, `test/segmentHistoryScreen.test.tsx`, and new renderer tests.
- **API usage / storage:** none. The chart reads the same cached efforts.
- **Dependencies:** none.
