## 1. Chart data and scale

- [x] 1.1 `src/screens/RideDetail/historyData.ts`: replace `HistoryChart`'s `x`/`y`/`ids`/`range` with `bars` (timed, dated efforts, oldest first, as today's sort), `fastestId`, `fastestS`, `slowS = min(slowest, 1.5 × fastestS)` and `capped`. Still `null` with fewer than two timed efforts.
- [x] 1.2 Add `barHeight(t, chart, barRows)` (in levels, from 1 to `8 × barRows`, see design) and `chartWindow(chart, selectedId, chartOffset, capacity)`, which returns the visible bars, the selected bar's index in view (or none) and the resolved offset, counted from the newest bar.
- [x] 1.3 Update `test/historyData.test.ts`:
  - bars oldest first; two efforts in one ride keep their order; untimed efforts left out; under two timed efforts gives no chart
  - 5:10 / 4:32 / 4:50: 4:32 gets the full height and 5:10 gets 1, with 4:50 in between
  - 4:32 / 4:40 / 4:50 / 20:00: `slowS` is 6:48, `capped` is set, 20:00 gets 1, and the other three heights are distinct and in order
  - equal times: every bar gets the full height
  - window: 200 bars with capacity 45 opens on the newest 45; selecting the oldest shows the oldest 45 with the selection leftmost; moving the selection inside the window keeps the offset; an untimed selection keeps the offset and has no selected bar; adding an older bar doesn't change the bars in view

## 2. Bar renderer

- [x] 2.1 `src/render/bars.ts`: `barCells(heights, rows, colors?, width?)` returns `Cell[][]`, `rows` high and `n × (width + 1) − 1` wide, `width` columns per bar with a blank column between, filling each row with `" ▁▂▃▄▅▆▇█"`. `barWidth(n, columns)` picks the widest bars that fit, from 1 up to 8.
- [x] 2.2 `test/bars.test.ts`: the heights 1, 8, 9 and 16 in 2 rows give the expected characters per row; there's a gap column between bars; colours go to the right bar's cells; a height of `8 × rows` is full blocks all the way up.

## 3. History view

- [x] 3.1 `src/screens/RideDetail/SegmentHistory.tsx`: replace the `plotChart` line with the `★` row, the bar rows (through `BrailleView`, with gutter labels for the fastest time at the top and `slowS`, plus `+` when capped, at the bottom) and the `AxisRow` with first and last dates and the `▲`. The fastest bar is `ACCENT`. Take `chartOffset` as a prop.
- [x] 3.2 `historyLayout`: `chartRows` now includes the `★` row (bars get `chartRows − 1`). Keep the 3–8 limits, the note and the short-terminal rule.
- [x] 3.3 `src/screens/RideDetail/RideDetail.tsx`: add `chartOffset` to `HistoryState` (0 on open), and resolve it in `historySel`/`moveHistory` through `chartWindow`, using the chart capacity `ceil((width − 2 − GUTTER) / 2)`. Pass it to `SegmentHistory`.

## 4. Screen tests

- [x] 4.1 Update `test/segmentHistoryScreen.test.tsx`:
  - opening the history shows block bars, a `★` above the fastest bar and `▲` on the axis row, and no braille characters in the chart
  - `j` moves the `▲` one bar to the left (two columns); the existing "j moves the selection and the chart marker" test is adjusted to this
  - the one-effort note and the short-terminal tests still pass
  - a segment with more efforts than fit: `G` scrolls the chart so the `▲` is under the leftmost bar and the oldest date is shown
- [x] 4.2 Check that the live update test ("Backfill adds an effort") still passes, with the new effort's bar appearing and the selection kept.

## 5. Checks

- [x] 5.1 Remove unused imports and helpers left over from the line chart (`plotChart`, `xToCell` and `dateTicks` in `SegmentHistory.tsx`, `range` and `effortX` uses) without changing other screens.
- [x] 5.2 Run `npm test`, `npm run typecheck` and `npm run build`
- [x] 5.3 Run `openspec validate segment-history-bar-chart --strict`
