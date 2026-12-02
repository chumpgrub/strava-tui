## Context

The feed (`src/screens/Feed.tsx`) renders inside the app shell's padded box, which takes `SHELL_ROWS = 5` rows (header, padding, status bar) and 2 columns. Today it stacks a one-line `WeeklySparkline`, an optional summary line, an optional search box and the `Table`. The table's height is the rest of the rows, and its column layout is `layoutColumns(columns - 2 - MARKER_WIDTH)`.

The segment history already has the parts this change needs:
- `Frame`, a titled rounded border, which is private to `SegmentHistory.tsx`;
- `historyLayout`, a pure function that splits rows between chart and table and leaves the chart out when the table would get too few rows;
- `render/bars.ts` (`barCells`, `barWidth`, `barStart`) for block-eighths bars, and `axisRow`/`Tick` in `render/chart.ts` for an axis line.

See `proposal.md` for motivation and `specs/ride-feed/spec.md` for the behaviour.

## Goals / Non-Goals

**Goals:**
- Reuse `Frame`, `barCells` and `axisRow` as they are, without forking them.
- Choose the layout with one pure, unit-tested function, like `historyLayout`.
- Short terminals look and behave exactly like today.

**Non-Goals:**
- Changing `Frame`'s look or the segment history's layout.
- Any data beyond the current 12-week totals (filter-aware data is `feed-linked-chart`).

## Decisions

### 1. Move `Frame` to `src/components/Frame.tsx`, with a `bare` mode
`Frame` and `FRAME` move as they are, and `SegmentHistory.tsx` imports them. `panelLayout` and its test keep working because `SegmentHistory.tsx` re-exports `FRAME`.
*Alternative:* a second, feed-only border. Rejected because the two would drift apart, and the point is that the screens look the same.

`Frame` gains `bare`, which draws no title or border but keeps the same element tree. The feed always wraps the table section in `Frame` and sets `bare` in the flat step. Rendering separate trees per step remounted the search box whenever a keystroke changed the step: at 24 rows, the first character typed adds the summary line, which tips compact into flat, and the next keystroke was lost. A screen test covers this.

### 2. `feedLayout(rows, extras)`: three steps, one function
In `src/feed/layout.ts`:

```
avail       = rows − SHELL_ROWS                 (rows the feed has)
tableFixed  = FRAME + 1 (header) + extras       (extras = summary line + search box)
full:     barRows = min(5, avail − tableFixed − MIN_TABLE_ROWS − (FRAME + 3))
          if barRows ≥ 3 → band = FRAME + 1 (peak label) + barRows + 1 (axis) + 1 (stats)
compact:  band = FRAME + 1 (peak label) + 2 + 1 (stats);  if avail − tableFixed − band ≥ MIN_TABLE_ROWS
flat:     band = 1 (sparkline line), no frames, tableFixed = 1 + extras
tableRows = avail − band − tableFixed
```

`MIN_TABLE_ROWS = 10`. With no extras, this gives: 40 rows → full with 5 bar rows (22 table rows); 30 rows → full with 5 (12); 27 rows → full with 4 (10); 26 rows → full with 3 (10); 25 rows → compact (11); 24 rows → compact (10); 23 rows or fewer → flat.

`extras` is part of the calculation, so opening search on a borderline terminal can step the band down one level. That matches how `historyLayout` treats its fixed rows. The alternative of always reserving the summary row wastes a row in the common case.

### 3. `WeeklyChart` component, sparkline kept for the flat step
`src/components/WeeklyChart.tsx` renders the band (full or compact) inside `Frame`. The existing `WeeklySparkline` stays as the flat step, so short terminals render exactly as today.

The chart has no y-axis gutter. The plot is indented 2 columns so the bars line up with the table's Date column (past the `›` marker), and it is `width − FRAME − 2` columns wide. `barWidth(12, plot)` gives the bar width, and every bar is drawn in `ACCENT`, as the sparkline is today.

The scale comes from a label on its own row above the bars: the largest week's total, rounded to whole units (`74 mi`), centred on that bar's middle column and clamped to the plot. `peakLabel` is pure and unit-tested. *Alternative, the first version:* the total in a left gutter beside the top bar row. Rejected because, unlabelled, it read as a stat ("74 mi of what?") rather than as the scale of the tallest bar. It also cost 9 columns of bar width.

Axis ticks are built in `weekly.ts` (`monthTicks(firstMonday, weeks, bw)`). Bar 0 gets the month of its Monday. Bar `i > 0` gets the month of the 1st if its Monday–Sunday range contains a 1st. A tick is dropped if it would start less than one column after the previous label ends. The result goes through `axisRow`.

### 4. Extend `weeklyDistance` instead of adding a second pass
`WeeklyTotals` gains `firstMonday` (day number of bar 0), `thisWeekRides` and `thisWeekTimeS`, gathered in the same loop. A helper `vsAverage(totals)` returns the rounded percentage, or `null` when the average is 0. The average stays defined as today (12 weeks, current week included), so the existing test still holds.

### 5. Table inside the frame: width − FRAME
In the framed steps, `layoutColumns(columns − 2 − FRAME − MARKER_WIDTH)`. `Row` already sets its width from `layoutWidth`, so the highlight ends inside the border. In the flat step the width is unchanged.

### 6. Empty states render inside the table frame
The "Syncing…", "No rides found", and "No rides match" messages go where the table would be, inside the `Rides · n` frame, so the screen layout doesn't jump when the first rides arrive. The filter panel still replaces the whole screen, as before.

## Risks / Trade-offs

- [The band costs table rows on medium terminals (24 rows: 17 → 11 table rows)] → `MIN_TABLE_ROWS` guarantees 10. Below 23 rows, the layout falls back to today's layout. The threshold is one constant if it feels too tight.
- [Feed UI tests depend on row counts at 24 rows] → update the expected counts. Add layout unit tests so row counts are tested in one place.
- [Bar labels round to whole km/mi; small weeks look empty] → by design: bars show shape, and the stats line carries exact numbers.
