# feed-panel Specification

## Purpose

The feed's side panel: on wide terminals, a column of framed panels beside a slim ride table that summarises whatever the filters and search select (the lens), and shows the selected ride's detail.

## Requirements

### Requirement: Panel and slim table
When the terminal is at least 120 columns wide, the feed SHALL show the side panel to the right of the ride table, with one blank column between them. The panel SHALL be 40% of the feed's width, between 40 and 64 columns, and never so wide that the table gets fewer than 77 columns. Beside the panel, the table SHALL be drawn in its titled frame (`Rides · <n>`), use the feed's full height (the weekly band from `ride-feed` is not shown above it), and show these columns in this order: date, type, name, distance, moving time, elevation gain. The name takes the remaining width. No column is dropped. Below 120 columns, the panel SHALL NOT be shown, and the feed SHALL behave as described in `ride-feed`. Every panel SHALL be drawn in a dimmed, rounded, titled border. The panel SHALL re-lay itself out when the terminal is resized.

#### Scenario: Wide terminal
- **WHEN** the terminal is 160 columns wide
- **THEN** the panel appears to the right of the table, and the table shows date, type, name, distance, time and elevation, without speed, HR, power, PRs or relative effort

#### Scenario: Narrow terminal
- **WHEN** the terminal is 119 columns wide
- **THEN** no panel is shown, and the feed shows the weekly band above the full-column table

#### Scenario: Resize across the threshold
- **WHEN** the terminal is widened from 100 to 140 columns with the 30th ride selected
- **THEN** the panel appears, the band above the table goes, and the 30th ride is still selected

#### Scenario: Table uses the full height
- **WHEN** the panel is shown on a 40-row terminal
- **THEN** the table's frame starts on the feed's first row and ends on its last

### Requirement: The lens
The lens SHALL be the set of rides the table lists: every cached ride that matches the filters and the search, regardless of sort. Every panel SHALL be computed from the lens alone. The lens's name SHALL be the filter description shown in the summary line (for example `indoor · this year`), or `all rides` when no filter is set, followed by `· "<search>"` when a search is active.

The lens metric SHALL follow the type filter: moving time for `indoor`, elevation gain for `mtb` and `e-mtb`, and distance for every other value, `all` and `outdoor` included. Distances and elevations follow the `units` setting. Times are shown in hours.

#### Scenario: Filters change the panels
- **WHEN** the gravel filter is applied
- **THEN** the tiles, the weekly chart and the calendar count gravel rides only

#### Scenario: Search narrows the lens
- **WHEN** the search is `commute` and 40 rides match
- **THEN** the tiles show 40 rides, and the lens name ends in `· "commute"`

#### Scenario: Sort doesn't change the lens
- **WHEN** the feed is re-sorted by HR
- **THEN** every panel's numbers stay the same

#### Scenario: Metric for indoor
- **WHEN** the indoor filter is applied
- **THEN** the weekly chart is titled `Weekly time`, its bars are hours per week, and the calendar shades by time

#### Scenario: Metric for MTB
- **WHEN** the mtb filter is applied
- **THEN** the weekly chart is titled `Weekly climbing`, and its bars are elevation gain per week

### Requirement: Tiles
The top panel SHALL be titled with the lens's name and SHALL show four totals over the whole lens, each as a value above a muted label: ride count (`rides`), total distance (`distance`), total moving time (`time`, in whole hours) and total elevation gain (`climbing`). When the type filter is `indoor`, distance and climbing SHALL be replaced by the average of the rides' average power (`avg power`, over indoor rides that have it) and the total energy (`kJ`), both labelled as Strava's figures. Values of 10,000 or more SHALL be abbreviated to thousands (`141k ft`). An empty lens shows zeros.

#### Scenario: All rides
- **WHEN** no filter is set and the cache holds 178 rides totalling 2,088 mi, 165 hours and 141,076 ft
- **THEN** the tiles read `178 rides`, `2,088 mi distance`, `165 h time` and `141k ft climbing`

#### Scenario: Indoor tiles
- **WHEN** the indoor filter is applied and the indoor rides average 198 W and total 52,300 kJ
- **THEN** the tiles show rides, time, `198 W avg power` and `52k kJ`, with no distance or climbing tile

#### Scenario: No rides match
- **WHEN** the filters match no rides
- **THEN** the tiles show `0 rides` and zero totals

### Requirement: Panel weekly chart
Below the tiles, the panel SHALL show a bar chart of the lens metric per week (Monday-start, local time), titled `Weekly <distance|time|climbing>`. It SHALL keep the bar style, the peak label above the tallest bar, and the axis row of month labels from `ride-feed`'s "Weekly distance chart".

**Range.** The chart's weeks SHALL be the date filter's range: for `30d`, `90d` and `year`, from the week containing the range's first day to the current week; for `custom`, from the week of `from` to the week of `to`, where a missing `from` uses the first matching ride's week and a missing `to` the current week; for `all`, from the first matching ride's week to the current week.

**Viewport.** The chart SHALL show as many weeks as fit, at one column per bar with a blank column between bars. When the whole range fits, the bars widen to fill the chart (up to 8 columns), and the chart doesn't pan. Otherwise the chart SHALL start at the right end of the range.

**Selection.** While the feed is sorted by date (either direction), the bar of the selected ride's week SHALL be drawn in the accent colour and the others dimmed, and the chart SHALL pan by as few weeks as needed to keep that week in view. Under any other sort, every bar SHALL be drawn in the accent colour, and the chart SHALL return to the right end of the range. Changing the filters or the search SHALL return the chart to the right end of the range. Opening a ride and returning SHALL keep the chart where it was.

**Stats line.** Below the axis, the chart SHALL show the average per week over the weeks in view, labelled with their span (`avg 52.3 mi/wk · Jul–Nov`). When the range includes the current week, the line SHALL start with this week's total (`this week 12.4 mi · `). Otherwise "this week" is left out.

When no ride matches, the chart SHALL show a muted note in place of the bars.

#### Scenario: Year filter range
- **WHEN** the date filter is `this year`, the terminal fits 18 weeks, and it's the 48th week of the year
- **THEN** the chart shows the latest 18 weeks and can pan back to the first week of January

#### Scenario: Short range widens bars
- **WHEN** the date filter is `last 30 days`
- **THEN** the chart shows the 5 weeks of the range, with bars wider than one column, and doesn't pan

#### Scenario: Panning with the selection
- **WHEN** the feed is in the default order, the chart shows 18 weeks, and the user moves the selection to a ride 25 weeks ago
- **THEN** the chart pans so that ride's week is the leftmost week in view, and its bar is drawn in the accent colour

#### Scenario: No highlight under another sort
- **WHEN** the feed is sorted by distance
- **THEN** no bar is highlighted, and the chart shows the latest weeks of the range

#### Scenario: Filter change resets the chart
- **WHEN** the chart has been panned back a year and the user applies the indoor filter
- **THEN** the chart shows the latest weeks of the new range

#### Scenario: Past custom range
- **WHEN** the date filter is a custom range from 2024-03-01 to 2024-10-31
- **THEN** the chart covers March to October 2024, and the stats line has no "this week"

#### Scenario: Average over the weeks in view
- **WHEN** the chart shows 18 weeks from July to November with 940 mi between them
- **THEN** the stats line reads `avg 52.2 mi/wk · Jul–Nov`, after this week's total

### Requirement: Calendar heatmap
Below the weekly chart, the panel SHALL show a calendar titled `Calendar`: seven rows, Monday to Sunday, each labelled with its day's initial, and one column per week, aligned under the weekly chart's bars and covering the same weeks. Each day SHALL be shaded by its total of the lens metric, in the accent colour, at four levels relative to the largest day in view: `░` (up to a quarter), `▒` (up to half), `▓` (up to three quarters) and `█` (more). A day with no rides shows a muted `·`, and days after today or outside the range are blank. The selected ride's day SHALL be shown in inverse video. The calendar SHALL pan with the weekly chart.

#### Scenario: Riding rhythm
- **WHEN** the athlete rides most Saturdays and rarely on Fridays
- **THEN** the Saturday row is mostly shaded and the Friday row is mostly `·`

#### Scenario: Shading levels
- **WHEN** the largest day in view is 80 km and another day is 30 km
- **THEN** the 80 km day shows `█` and the 30 km day shows `▒`

#### Scenario: Selected day
- **WHEN** a ride on Tuesday 10 November is selected
- **THEN** that day's cell is in inverse video

#### Scenario: Future days
- **WHEN** today is Wednesday
- **THEN** Thursday to Sunday of the current week are blank

### Requirement: Ride card
The bottom panel SHALL show the selected ride, titled with its name, in three lines:
1. its date, type label and bike name (left out when the ride has no bike);
2. by type:
   - indoor: average power, weighted average power and energy (`212 W · 228 W wtd · 640 kJ`);
   - `mtb` and `e-mtb`: climbing per distance (`112 ft/mi`) and average speed;
   - every other type: average speed and maximum speed;
3. average and maximum heart rate (`HR 142 / 171`), relative effort (`RE 88`) and PR count (`★ 3 PRs`, left out when zero).

Missing values SHALL show a muted `—`. Power SHALL be shown only for indoor rides. When the ride has a route, the card SHALL draw it below the numbers as a braille map fitted to the space. A ride without a route shows no map. When no ride is selected (an empty list), the card shows a muted note. The card SHALL update as the selection moves.

#### Scenario: Road ride
- **WHEN** a road ride with average speed 18.2 mph, maximum 38.4 mph, HR 142/171, relative effort 88 and 3 PRs is selected
- **THEN** the card shows `18.2 mph · max 38.4 mph` and `HR 142 / 171 · RE 88 · ★ 3 PRs`, with the route below

#### Scenario: Indoor ride
- **WHEN** an indoor ride with average power 212 W, weighted 228 W and 640 kJ is selected
- **THEN** the card's second line is `212 W · 228 W wtd · 640 kJ`

#### Scenario: MTB ride
- **WHEN** an mtb ride of 10 mi with 1,120 ft of climbing is selected
- **THEN** the card's second line starts with `112 ft/mi`

#### Scenario: Ride without heart rate or PRs
- **WHEN** the selected ride has no heart rate and no PRs
- **THEN** the third line shows `HR — / —` and the relative effort, without a PR count

#### Scenario: Trainer ride without a route
- **WHEN** a trainer ride with no route is selected
- **THEN** the card shows its numbers and no map

### Requirement: Panel height
The panel SHALL fit the feed's height. The tiles (4 rows with their border) and the ride card's numbers (5 rows) SHALL always be shown, and the weekly chart SHALL keep at least 2 bar rows. Rows beyond that go first to the chart, up to 5 bar rows, then to the card's map (at least 5 rows, or none), then to the calendar (9 rows with its border, shown whole or not at all), and finally to the card's map, up to 12 rows. When the feed's height can't hold the tiles, a 2-row chart and the card's numbers, the panel SHALL NOT be shown.

#### Scenario: Tall terminal
- **WHEN** the panel is shown on a 50-row terminal
- **THEN** it shows the tiles, a 5-bar-row chart, the calendar, and the ride card with its map

#### Scenario: Calendar goes first
- **WHEN** the panel is shown on a 30-row terminal
- **THEN** it shows the tiles, the chart and the ride card with a map, but no calendar

#### Scenario: Map goes next
- **WHEN** the panel is shown on a 24-row terminal
- **THEN** it shows the tiles, the chart and the card's numbers, with no map and no calendar

#### Scenario: Too short for the panel
- **WHEN** a 140-column terminal is 20 rows high
- **THEN** no panel is shown, and the feed behaves as described in `ride-feed`
