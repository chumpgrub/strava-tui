## Why

The feed is still mostly a wide table with one chart on top, and the filters only narrow the list. The cache holds far more than the feed shows: 12 years of rides, a route for nearly every ride, gear mileage, and heart rate, relative effort and power, which the feed only shows as table cells. On a wide terminal, the table spends its width on detail columns (HR, power, relative effort, PRs) that matter for reading one ride, not for finding it. Moving that detail into a ride card frees room for a panel that summarises whatever the filters select: a lens on the athlete's riding.

This change also absorbs the drafted `feed-linked-chart` change: filter-aware totals, a chart range set by the date filter, panning, and the selected-week highlight. Those ideas now apply to the panel as a whole, not to a band above the table.

## What Changes

- **Side panel on wide terminals:** when the terminal is wide enough for the slim table plus a panel (120 columns or more), the feed shows a column of framed panels to the right of the table. Below that width, the feed is unchanged: the framed band above the full-column table, from `feed-frame-layout`.
- **Slim table beside the panel:** with the panel shown, the table lists Date, Type, Name, Distance, Moving time and Elevation. It uses the full height, because the weekly band moves into the panel. Without the panel it keeps today's columns and drop order.
- **The lens:** the rides the table lists (filters and search applied, sort ignored) are the lens. Every panel is computed from the lens, and each panel's title names it (e.g. `2026 · gravel`).
- **Lens-adaptive metric:** the panels' main metric follows the type filter: hours for `indoor`, climbing for `mtb` and `e-mtb`, distance otherwise. The tiles, the weekly chart and the calendar shading all use it.
- **Panels, top to bottom:**
  - **Tiles:** headline totals for the lens: ride count, distance, moving time and climbing. For `indoor`, distance is replaced by average weighted power and total kJ, labelled as coming from Strava.
  - **Weekly chart** (moved from the band, absorbing `feed-linked-chart`): weekly bars of the lens metric. The date filter sets the range (open ends use the first matching ride or the current week). The chart shows as many weeks as fit and pans as little as needed to keep the selected ride's week in view under date sort, where that week's bar is highlighted. Under any other sort the chart rests on the latest week, without a highlight. The peak label stays. The stats line averages the weeks in view, and "this week" appears only when the range includes the current week.
  - **Calendar:** a 7-row heatmap (Monday–Sunday) of the same weeks as the chart, with each day shaded in four levels of the lens metric and the selected ride's day marked.
  - **Ride card:** the selected ride's detail that left the table: speed, average and maximum HR, relative effort and PR count. Climbing per distance is added for MTB, and average and weighted power plus kJ for indoor rides. A small route map is drawn from the ride's summary polyline when it has one. Missing values show a muted `—`, as in the table.
- **Height:** when the panel doesn't fit the terminal's height, panels give up space in this order: the calendar first, then the card's route map, then chart rows. The tiles and the card's numbers always stay.
- **Sort menu:** `S` opens a list of every sortable field, including those not shown in the slim table (speed, HR, power, PRs, relative effort). The menu sets the sort. `s` and `←`/`→` keep working on visible columns. A sort on a hidden field shows in the summary line, as it does today.
- **No API calls:** everything comes from the cache. The card reads its extra fields (maximum HR, weighted power, kJ, polyline) for the selected ride from cached rows.

Out of scope (candidates for a later change): a year-against-year cumulative chart; a map of every route in the lens; a type-mix bar; a fitness strip; streaks; a key to show the panel on narrow terminals; choosing the metric by hand; changing filters from the panel.

## Capabilities

### New Capabilities
- `feed-panel`: the feed's side panel. Covers when it is shown, the lens and its adaptive metric, the tiles, the weekly chart (range, panning, selected-week highlight, viewport stats), the calendar heatmap, the ride card, and how panels give up height.

### Modified Capabilities
- `ride-feed`: "Feed columns" and "Responsive column layout" add the slim column set used beside the panel. "Weekly distance chart" applies only when the panel isn't shown. "Column sorting" adds the `S` sort menu for fields that aren't visible. "Keyboard navigation" lists `S`.

## Impact

- **Supersedes:** the drafted `feed-linked-chart` change, which is removed. Its behaviour is specified here under `feed-panel`.
- **Code:**
  - `src/feed/layout.ts`: the panel decision (width) and its height budget, on top of the existing step layout.
  - `src/feed/columns.ts`: the slim column set.
  - `src/feed/lens.ts` (new): the lens metric, the week domain from the date filter, the totals per week and per day, and viewport stats. It grows out of `src/feed/weekly.ts`.
  - `src/feed/state.ts`: the chart viewport offset, and resets on filter, search and sort changes.
  - `src/components/WeeklyChart.tsx`: lens metric, viewport, per-bar highlight, and a title from the lens.
  - `src/components/` (new): `Tiles`, `CalendarHeatmap`, `RideCard`, `SortMenu`.
  - `src/screens/Feed.tsx`: the table and panel side by side, and the `S` key.
  - `src/db/repo.ts`: a read of one ride's card fields (maximum HR, weighted power, kJ from the raw summary, polyline).
  - `src/render/map.ts`: reused for the card's route; no changes expected.
- **Tests:** lens metric per type filter; week domain per date preset; viewport panning and resets; calendar shading levels; ride card per ride type and with missing data; panel shown or hidden by width; height priority; sort menu; slim columns.
- **API usage / storage:** none. No schema change: kJ is read from the cached raw summary.
- **Dependencies:** none.
