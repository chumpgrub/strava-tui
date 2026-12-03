## Why

The segment history (opened from the ride detail's Segments tab) packs its parts tight. The `Efforts` frame, and the segment panel beside it, start on the row right under the summary line. Inside the frame, the table's header row sits directly under the chart's date axis. The summary reads as part of the frame, and the axis dates run into the column headings. The Overview tab already gets one blank line to set its zone strip apart, and this gives the history the same breathing room.

## What Changes

- One blank line between the summary line and the row of frames below it: the `Efforts` frame and, when shown, the segment panel's `Elevation` and `Map` frames. Both sides move down together, so their tops stay level.
- One blank line inside the `Efforts` frame, between the chart's date axis row and the table's header row. It's only there when the chart is drawn, not under the "a chart needs at least two efforts" note.
- Both blank lines are shown only when there's room. The chart keeps its full 8 rows (the `★` row and 7 bar rows) before either blank line is added. As the height shrinks, the line between the chart and the table goes first, then the line above the frames. After that the existing steps apply: the chart shrinks, then it's left out before the table is cut.
- Without a chart (fewer than two timed efforts), the line above the frames is shown when the table still gets at least 3 rows with it.
- At 80×24 nothing changes: the history gets 15 rows, the chart already has only 6 of its 8 rows there, so neither blank line is shown. Both appear from about 28 terminal rows. At 120×40 the table shows 2 fewer rows (12 instead of 14).

Options considered and not chosen:
- Always showing both blank lines. At 80×24 the chart would drop from 6 rows to 4.
- A blank line under the note as well. The note is one muted line, not a graphic, so it doesn't run into the headings the way the axis dates do.

## Capabilities

### New Capabilities
<!-- none -->

### Modified Capabilities
- `segment-history`: "History contents" adds the blank line above the frames and the blank line between the chart and the table, and when each is shown. "History chart" puts the blank lines ahead of the chart in the short-screen order. "History segment panel" says the panel starts below the blank line when it's shown.

## Impact

- `src/screens/RideDetail/SegmentHistory.tsx`: `historyLayout` decides both blank lines and returns them with the chart and table rows; the component draws them; the panel's rows start below the top blank line.
- `src/screens/RideDetail/RideDetail.tsx`: already uses `historyLayout(...).tableRows` for the table's page size, so it picks up the smaller table with no change of its own (to be checked).
- Tests: `test/historyLayout.test.ts` (new `historyLayout` cases), `test/segmentHistoryScreen.test.tsx` (render checks, and short-terminal tests rechecked against the new order).
- No data, key, config or dependency changes.
