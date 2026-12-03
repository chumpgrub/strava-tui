## Context

`SegmentHistory.tsx` sizes the history with two pure functions:
- `historyLayout(height, timed)` takes the rows inside the `Efforts` border plus the header and summary (the caller passes `height − FRAME`). It splits them into chart rows (up to 8: the `★` row and 7 bar rows, plus one axis row counted separately) and table rows, keeping at least 3 table rows, and leaves the chart out before cutting the table.
- `panelLayout(width, height)` gives the panel every row below the header and summary (`PANEL_TOP_ROWS = 2`).

`RideDetail.tsx` also calls `historyLayout(height − FRAME, timed).tableRows` for the table's page size and scroll offset, and `panelLayout(...).left` for the chart's bar capacity. So the two must agree with what the component draws.

The history's height is the tab's: 15 at 80×24, 30 at 120×40. The chart reaches its full 8 rows from a history height of 17 today.

## Goals / Non-Goals

**Goals:**
- `historyLayout` stays the single place that decides how the rows are split, now including both blank lines, so the shrink order can be unit-tested without rendering.
- The table's page size in `RideDetail` keeps matching the drawn table.

**Non-Goals:**
- Any change to the panel's own split between profile and map, the chart's width, or the bar window.
- A blank line under the "a chart needs at least two efforts" note (see proposal).

## Decisions

**1. `historyLayout` returns `topGap` and `chartGap` alongside the rows.**
It tries three spacings in order: both gaps, then only the top gap, then none. It keeps the first one where the chart gets its full `MAX_CHART_ROWS`. Each gap takes one row off the rows it splits. With fewer than two timed efforts there's no chart, so `chartGap` is always false; `topGap` is kept when the table still gets `MIN_TABLE_ROWS` with it. When none of the gapped spacings work, the result is exactly today's.
- *Alternative: fixed height thresholds (e.g. gaps from a history height of 19).* That duplicates the arithmetic and drifts if `FIXED_ROWS` or the chart cap change. Re-running the split (pure and cheap) keeps one source of truth, as `overviewLayout` does for its strip gap.

**2. The panel takes the top gap from its height.**
`SegmentHistory` calls `panelLayout(width, height − (layout.topGap ? 1 : 0))` and draws the blank row once, above the `Box` holding both the `Efforts` frame and the panel, so their tops stay level. `panelLayout` itself doesn't change. `RideDetail` only reads `.left` from it, which doesn't depend on height.
- *Alternative: a `topGap` parameter on `panelLayout`.* That adds a second way to express the same thing; subtracting the row at the call site is enough.

**3. The chart gap is a top margin on the table.**
Inside the frame, the `DataTable` gets `marginTop={1}` (via a wrapping `Box`) when `layout.chartGap`. The table keeps `height={layout.tableRows}`, so the frame's height adds up.

**4. `RideDetail` needs no change.**
It already passes the same `height − FRAME` to `historyLayout`, and `tableRows` now already accounts for the gaps, so the page size and scroll offset follow. A test confirms it: `G` and paging at a size where the gaps are shown keep the selection visible.

## Risks / Trade-offs

- [Short-terminal render tests in `segmentHistoryScreen.test.tsx` size the screen from the old row counts] → Recheck each against the new order, rather than bumping numbers. Each should still test the step it's named after (chart left out, table cut).
- [The table shows two fewer rows at mid heights (e.g. 14 → 12 at 120×40)] → Accepted; it scrolls, and that's the cost of the spacing the user asked for.
- [`historyLayout` has no unit tests today] → Add them in `test/historyLayout.test.ts` next to the `panelLayout` cases.
