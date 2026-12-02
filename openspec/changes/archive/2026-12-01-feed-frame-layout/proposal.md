## Why

The feed is the home screen, but it reads as one long table with a single line of sparkline and stats above it. Weekly volume is the number most riders check first, and a one-row sparkline shows its shape but no detail. The segment history already uses titled, dimmed borders to separate its parts. Giving the feed the same frames, plus a proper weekly chart, makes it easier to take in at a glance and makes the screens look consistent.

## What Changes

- **Shared frame:** the titled, dimmed rounded border (`Frame`) moves out of the segment history into a shared component. The segment history uses it unchanged.
- **Weekly chart band:** the one-line sparkline is replaced by a framed band above the table. It is titled `Weekly distance · 12 weeks` and holds:
  - a multi-row bar chart of distance per week for the same 12 weeks (Monday-start, local time). It uses the block-eighths bars the segment history chart already uses, with bars scaled to fill the frame's width;
  - an axis row with month labels under the week where each month starts;
  - a stats line: this week's distance, rides and moving time, the 12-week average per week, and this week's change against that average (`▲ 12%` / `▼ 41%`).
- **Framed table:** the table is drawn inside a frame titled `Rides · <count>`. The search/filter/sort summary line and the search box sit inside the frame, above the table header. The table, and the selected row's highlight, end inside the frame, so the column layout gets 2 fewer columns (columns are dropped in the existing order).
- **Steps by height:** the band gives up rows before the table does:
  - tall terminals: the full band (bar chart of up to 5 rows, axis row and stats line);
  - medium terminals: a compact band (2 bar rows and the stats line, no axis row);
  - short terminals: no band and no frames. The feed falls back to today's single sparkline line, so small terminals lose no table rows.
  A band is shown only when the table keeps at least 10 ride rows.
- **Same data as today:** the chart and stats still cover all cached rides over the last 12 weeks, whatever the search, filters or sort. (`feed-linked-chart` changes that.)

Out of scope: filter-aware totals, panning, linking the chart to the selection, choosing a metric other than distance, extra stats such as streaks, year-to-date or fitness, and framing the Fitness or Ride detail screens.

## Capabilities

### New Capabilities
<!-- none -->

### Modified Capabilities
- `ride-feed`: "Weekly distance sparkline" becomes "Weekly distance chart": a framed multi-row bar chart with an axis row and a stats line, and the height steps that fall back to the sparkline. "Responsive column layout" adds the table's titled frame, with the summary line and search box inside it.

## Impact

- **Code:**
  - `src/components/Frame.tsx` (new): `Frame` and `FRAME`, moved from `src/screens/RideDetail/SegmentHistory.tsx`, which then imports them.
  - `src/components/WeeklyChart.tsx` (new): the framed band (bars via `render/bars.ts`, axis row, stats line). `src/components/Sparkline.tsx` stays as the short-terminal fallback.
  - `src/feed/weekly.ts`: weekly totals add ride count and moving time for this week, the change against the average, and the Monday of each week for axis labels.
  - `src/screens/Feed.tsx`: the band and table frames, and a layout function (like `historyLayout`) that splits rows between the band and the table and chooses the step.
  - `src/feed/columns.ts` / `src/components/Table.tsx`: layout width less the frame.
- **Tests:** the layout steps at several terminal heights, the bar chart and axis labels, the stats line (including a zero-ride week and a first week with no history), and the table staying inside its frame at narrow widths.
- **API usage / storage:** none.
- **Dependencies:** none.
