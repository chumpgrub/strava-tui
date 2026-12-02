## 1. Shared frame

- [x] 1.1 Move `Frame` and `FRAME` from `src/screens/RideDetail/SegmentHistory.tsx` to `src/components/Frame.tsx`; import them in `SegmentHistory.tsx` and re-export `FRAME` so existing imports and tests keep working

## 2. Weekly data

- [x] 2.1 Extend `weeklyDistance` in `src/feed/weekly.ts` with `firstMonday`, `thisWeekRides` and `thisWeekTimeS`, and add `vsAverage(totals)` (rounded percent, `null` when the average is 0)
- [x] 2.2 Add `monthTicks(firstMonday, weeks, barWidth)` building axis ticks: bar 0 labelled with its Monday's month, later bars with the month whose 1st falls in their week, dropping labels that would touch the previous one
- [x] 2.3 Unit tests in `test/feed.test.ts` for the new totals, `vsAverage` (above, below, level, zero average) and `monthTicks` (month starts, first bar, collisions)

## 3. Layout

- [x] 3.1 Add `feedLayout(rows, extras)` in `src/feed/layout.ts` returning the step (`full` / `compact` / `flat`), bar rows and table rows, per design decision 2 (`MIN_TABLE_ROWS = 10`)
- [x] 3.2 Unit tests for `feedLayout` at 40, 30, 27, 26, 25, 24, 23 and 20 rows, and with the summary line and search box open

## 4. Weekly chart band

- [x] 4.1 Add `src/components/WeeklyChart.tsx`: a `Frame` titled `Weekly distance · 12 weeks` with the bar chart (`barCells`, accent bars, the largest week's total above its bar), the axis row (full step only) and the stats line
- [x] 4.2 Stats line text: `this week <dist> · <n> ride(s)[ · <time>][ · ▲/▼/± <p>% vs avg] · avg <dist>/wk`, following units

## 5. Feed screen

- [x] 5.1 Use `feedLayout` in `src/screens/Feed.tsx`: render `WeeklyChart` for full/compact and `WeeklySparkline` for flat; size the table from `tableRows`
- [x] 5.2 In framed steps, wrap the summary line, search box and table (or the empty-state message) in a `Frame` titled `Rides · <n>`, and lay columns out in `width − FRAME`
- [x] 5.3 Update `test/feedUi.test.tsx` for the new row counts, and add screen tests: full band at 40 rows, compact at 24, flat at 20, the `Rides · n` title, the summary inside the frame, and no line wider than the terminal at 60 columns

## 6. Verify

- [x] 6.1 Run typecheck and the full test suite; run the app and check the feed at a tall, medium and short terminal size
