## 1. Data

- [x] 1.1 Add `kilojoules: number | null` to `FeedRide`, read with `json_extract(raw_json, '$.kilojoules')` in `listFeedRides`; update fixtures and the repo test
- [x] 1.2 Add `src/feed/lens.ts`: `lensMetric`, `metricValue`, `weekRange` (every date preset, open-ended custom ranges), `lensWeeks`, `lensDays`, `tiles` (default and indoor, with abbreviation ≥ 10,000) and `lensName`
- [x] 1.3 Unit tests for `lens.ts`: metric per type filter, range per preset and custom ends, weekly and daily totals, tiles (all rides, indoor, empty lens), lens name with and without search

## 2. Layout and viewport

- [x] 2.1 Add `panelWidth(width)` and `panelLayout(height)` to `src/feed/layout.ts` per design decisions 1–2, and the panel mode of `feedLayout` (no band)
- [x] 2.2 Add `weekWindow(range, selectedWeek, offset, capacity)` per design decision 5; add `chartOffset` to `FeedUiState` and reset it on filter, search and non-date sort changes
- [x] 2.3 Unit tests: panel width at 119, 120, 160 and 200 columns; panel heights at 20, 24, 30 and 50 rows; window panning to a selected week, no selection, a range narrower than capacity, and resets

## 3. Panels

- [x] 3.1 Generalise `WeeklyChart` per design decision 6 (weeks, metric unit, title, optional highlight, stats line); the narrow band passes its existing 12-week data so its rendering is unchanged
- [x] 3.2 Add the panel chart's stats line (`this week … · avg … /wk · Jul–Nov`, "this week" only when the range includes it) with unit tests
- [x] 3.3 Add `src/components/Tiles.tsx`: four value-above-label tiles in a frame titled with the lens name
- [x] 3.4 Add `calendarCells` and `src/components/CalendarHeatmap.tsx` per design decision 7; unit tests for levels, empty and future days, alignment with bar widths and the selected day
- [x] 3.5 Add `cardLines` and `src/components/RideCard.tsx` with `useRideCard` per design decision 8; unit tests for road, mtb, indoor, missing HR, zero PRs and a ride without a bike

## 4. Feed screen

- [x] 4.1 Lay the table and panel side by side in `Feed.tsx` as one tree (design decision 3): slim columns and full-height table with the panel, unchanged narrow layout without it
- [x] 4.2 Wire the lens into the panels: visible rides, metric, range, `weekWindow` with the selected ride's week under date sort only, writing the resolved `chartOffset` back to state
- [x] 4.3 Add the `S` sort menu (`SortMenu`, `sortMenuOpen` in state), list `S` in `FEED_KEYS`
- [x] 4.4 Screen tests: panel shown at 160 columns and not at 119; slim columns; panels follow a filter and a search; chart highlight and panning with `j`/`G`; no highlight under a distance sort; calendar shown at 50 rows and not at 30; ride card updates with the selection; sort by HR from the menu, reverse, and cancel; resizing across 120 columns keeps the selection and an open search

## 5. Verify

- [x] 5.1 Typecheck, full test suite and build; render the feed at 160×50, 160×30, 120×24 and 100×30 and check each layout
