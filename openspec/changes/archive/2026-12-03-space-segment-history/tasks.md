## 1. Layout

- [x] 1.1 In `historyLayout` (`SegmentHistory.tsx`), return `topGap` and `chartGap`: try both gaps, then only the top gap, then none, and keep the first where the chart gets its full 8 rows; with fewer than two timed efforts, keep `topGap` only when the table still gets 3 rows, and never `chartGap`; otherwise return today's split unchanged
- [x] 1.2 In `SegmentHistory`, draw one blank row above the `Box` holding the `Efforts` frame and the panel when `layout.topGap`, and size the panel with `panelLayout(width, height − 1)` in that case so its top stays level with the frame's
- [x] 1.3 In `SegmentHistory`, put one blank row between the chart and the `DataTable` inside the frame when `layout.chartGap`
- [x] 1.4 Check that `RideDetail`'s `historyLayout(...).tableRows` (page size, scroll offset) needs no change now that the table rows account for the gaps

## 2. Tests and checks

- [x] 2.1 Add `historyLayout` cases to `test/historyLayout.test.ts`: both gaps at a tall height, the chart gap dropped first, then the top gap, before the chart loses a row; no gaps at the 80×24 history height (15) with the chart as before; no chart gap without a chart, and the top gap kept only while the table gets 3 rows
- [x] 2.2 Add render tests in `test/segmentHistoryScreen.test.tsx` for the spec's scenarios: at 120×40 a blank line above level `Efforts`, `Elevation` and `Map` frames and one between the axis and the table header; at 80×24 neither, with the chart as tall as before; a single effort at 120×40 with the top blank line and no blank line under the note
- [x] 2.3 Recheck the existing short-terminal and scrolling tests in `test/segmentHistoryScreen.test.tsx` ("a short terminal drops the chart…", "G scrolls the chart…", the panel sizes) against the new order; adjust sizes so each still tests the step it's named after, and confirm `G` keeps the selected row visible where the gaps are shown
- [x] 2.4 Run typecheck, lint and the full test suite
- [x] 2.5 Run the app against the local cache and check a segment's history at 80×24, 120×40 and 27 rows (history height 18) where only the top blank line shows, with and without the panel
