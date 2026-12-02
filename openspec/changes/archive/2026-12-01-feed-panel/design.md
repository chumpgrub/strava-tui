## Context

The feed (`src/screens/Feed.tsx`) has one tree for three height steps (`feedLayout` in `src/feed/layout.ts`): a framed weekly band above a framed table, falling back to a sparkline line. It renders from `FeedRide[]` (`repo.listFeedRides()`), filtered and sorted in memory. Weekly totals come from `src/feed/weekly.ts`, the band from `src/components/WeeklyChart.tsx`.

Existing pieces this change reuses:
- `Frame` (titled border, with a `bare` mode that keeps the tree stable).
- `render/bars.ts` (`barCells`, `barWidth`, `barStart`, `barMiddle`) and `axisRow`.
- The segment history's `chartWindow`: a window of bars kept in view with `resolveOffset`, its offset counted in bars hidden to the right and kept in screen state.
- `render/map.ts` (`routeFor`, `drawRoute`) for braille routes.
- `repo.getActivity(id)`, which returns every cached field of one ride, including `raw` (the summary JSON, where `kilojoules` lives).

Requirements: `specs/feed-panel/spec.md` and `specs/ride-feed/spec.md`. Motivation: `proposal.md`.

## Goals / Non-Goals

**Goals:**
- Pure, unit-tested functions for every number and layout decision (panel width, height budget, lens metric, week range, viewport, calendar levels, card lines). Components only draw.
- Keep the narrow-terminal feed exactly as it is now.
- One React tree whether the panel is shown or not, so a resize doesn't remount the search box or reset state.

**Non-Goals:**
- Two panel columns on very wide terminals. The panel stops at 64 columns, and the table takes the rest.
- Making the narrow band filter-aware. It keeps its spec as it is.
- Any new cached data or API calls.

## Decisions

### 1. Width: `panelWidth(width)`
```
W        = columns − 2                       (feed width)
SLIM_MIN = FRAME + MARKER_WIDTH + 11 + 10 + 20 + 9 + 8 + 9 + 5 gaps = 77
panel    = min(64, max(40, floor(0.4 × W)), W − 1 − SLIM_MIN)
shown    = panel ≥ 40   (W ≥ 118, so 120 columns)
```
At 120 columns the panel is 40 and the table 77. At 160 the panel is 62 and the table 95. At 200 it's 64 and 133. The type column stays 10 wide (`velomobile`).
*Alternative:* a third of the width, like the segment panel. Rejected because at 120 columns a third (39) is below the panel's minimum, and 40% leaves the table at its minimum width anyway.

### 2. Height: `panelLayout(height)` returns rows per part
```
H = rows − SHELL_ROWS
fixed: tiles 4 (FRAME + value + label), chart 7 (FRAME + peak + 2 bars + axis + stats), card 5 (FRAME + 3 lines)
if H < 16 → no panel (the feed uses the narrow layout, including at ≥ 120 columns)
extra = H − 16, spent in order:
  chart bars +1 … +3 (to 5)
  map  5        (only if extra ≥ 5, else 0)
  calendar 9    (only if extra ≥ 9, else 0)
  map  +… up to 12
```
50 rows → bars 5, calendar, map 12 (4 rows spare at the bottom). 30 rows → bars 5, map 6, no calendar. 24 rows → bars 5, no map. 20 rows → no panel.
Map rows are reserved even when the selected ride has no route, so the calendar doesn't jump as the selection moves. The space shows a muted "no route" note.

### 3. Narrow vs wide is one tree
`Feed` always renders `<Box row>{left}{panel?}</Box>`. On the left is the existing column (band, then the table frame). With the panel shown, the band element renders `null` in place of `WeeklyChart`/`WeeklySparkline`, and the table frame is never bare. The table's `Frame` keeps its position in the tree, so the search box isn't remounted when the panel appears or goes.
`feedLayout` gets one extra mode: when the panel is shown, `tableRows = H − FRAME − 1 − extras` (no band).

### 4. Lens data: `src/feed/lens.ts`
- `lensMetric(filters): "distance" | "time" | "elevation"`, and `metricValue(ride, metric)` (metres, seconds, metres; `null` elevation counts as 0).
- `weekRange(filters, rides, now): { first: number; last: number }` in Monday day numbers, per the spec's range rules. `rides` is the lens, for the open ends.
- `lensWeeks(rides, metric, range): number[]` (one total per week), and `lensDays(rides, metric, fromDay, toDay): Map<day, total>` for the calendar.
- `tiles(rides, filters)` returns the four tile values. Indoor uses `avgWatts` and the new `kilojoules`.
- `lensName(filters, search, units, bikeName)` reuses `describeFilters`.
These replace nothing in `weekly.ts`, which keeps serving the narrow band.

`FeedRide` gains `kilojoules: number | null`, read in `listFeedRides` as `json_extract(raw_json, '$.kilojoules')`. *Alternative:* a new column and migration. Rejected because the field is only read here, and `json_extract` over about 3,000 rows is cheap. It runs once per cache change, not per keypress.

### 5. Viewport: `weekWindow(range, selectedWeek, offset, capacity)`
Same shape as `chartWindow`: `capacity = floor((plot + 1) / 2)`, where `plot = panel − FRAME − 2` (indent). Weeks are indexed from the right end. With a selected week (date sort only), `resolveOffset` keeps it in view, moving as little as needed. Without one, the offset is 0. It returns `{ firstWeek, count, selected | null, offset }`. When `count < capacity`, `barWidth(count, plot)` widens the bars.
`FeedUiState` gains `chartOffset: number` (0 = right end). The feed writes the resolved offset back when the selection moves, as `RideDetail` does for the history. Applying filters, changing the search, and any sort whose column isn't `date` set it to 0.

### 6. `WeeklyChart` grows options, not a twin
`WeeklyChart` takes `{ weeks, firstMonday, metric, title, highlight?: number | null, stats: string, axis }` instead of `WeeklyTotals`. The narrow band passes the 12-week distance data and the old stats line. The panel passes the window. The per-bar colours become ACCENT for every bar, or ACCENT for the highlighted bar and `ROUTE_DIM` for the rest. `peakLabel` and `weekHeights` take the metric for the label's unit (`74 mi`, `12 h`, `8,200 ft`). One component keeps the two charts visually identical.

### 7. Calendar: `calendarCells(days, firstMonday, count, barWidth, today, selectedDay)`
Rows are Mon–Sun. Each week is `barWidth` cells wide plus a 1-column gap, so it lines up with `barStart`. The 2-column gutter holds the day initial and matches the chart's indent. Levels come from `ceil(4 × v / max)` → `░▒▓█` in ACCENT. A day with no rides gets a muted `·`. Days after today or outside the range are blank. The selected day is inverse. It's pure and returns the same `Cell` rows `BrailleView` draws, with an inverse flag per cell, the way `toRuns` already supports overlays.

### 8. Ride card: `useRideCard(repo, id)` and `cardLines(activity, gearName, units)`
The hook memoises `repo.getActivity(id)` per id and decodes the route with `routeFor({ summaryPolyline })`. The map is drawn with `drawRoute(route, { columns, rows, viewport: null })` (fitted). `cardLines` is pure and returns the three lines as text and muted parts, per the spec's per-type rules. Weighted power and kJ come from `weightedAvgWatts` and `raw.kilojoules`. Climbing per distance is `elevation / distance` in ft/mi or m/km. A synchronous SQLite read per selection move is fast enough: the existing feed already re-filters 2,883 rides per keystroke without trouble.

### 9. Sort menu: `SortMenu` component, `sortMenuOpen` in `FeedUiState`
It's modelled on `FilterPanel`: it replaces the feed while open, is a list of `COLUMNS` titles with the current sort's arrow, and applies `nextSort(current, column)` on `Enter`. It keeps the selected id the same way `s` does. `App`'s `inputFocused` doesn't need to change, because the menu takes no text, so `q` and `?` still work as everywhere else.

## Risks / Trade-offs

- [The calendar only appears at about 40+ rows] → by design (it goes first). If it's missed on laptop-height terminals, its priority swaps with the map in one place (`panelLayout`).
- [`chartOffset` panning makes the chart move under the user while scrolling] → it pans only when the selected week would leave the view, and only under date sort, where scrolling moves through time anyway.
- [Rides whose polyline is a virtual world (Zwift) draw a map with no real geography] → acceptable. The shape is still the ride, and the card doesn't claim a location.
- [The panel and the narrow band disagree: filter-aware vs all rides] → both are in the specs. Making the band filter-aware later is a separate, small change.
- [Very large lenses (all time, about 650 weeks) with `lensDays` over the whole range] → only the viewport's days are computed: about 200 days at most.

## Open Questions

- Exact wording of the indoor tiles' "Strava's figures" label (a muted `from Strava` line or a `*` marker). It's cosmetic and can be settled while implementing without changing the specs.
