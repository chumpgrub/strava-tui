## MODIFIED Requirements

### Requirement: Feed columns
When the side panel is not shown (see `feed-panel`), each row SHALL show the following columns; beside the panel, the table shows the slim set defined there:
- date (local start date)
- type: the ride's type label, as defined by the type filter (see "Filter panel"): `indoor` when the sport type is `VirtualRide` or the trainer flag is set, otherwise `road`, `gravel`, `mtb`, `e-bike`, `e-mtb` or `velomobile` for its sport type
- name
- distance
- moving time
- elevation gain
- average speed
- average heart rate
- average power
- PR count
- relative effort

Average power SHALL be shown only for indoor rides; outdoor rides leave that cell blank. A ride whose sport type has no type label SHALL show a muted `—` in the type column. Any other value that is missing SHALL render as a muted `—`, never as `0`, `NaN` or `undefined`. A PR count of zero SHALL render blank.

#### Scenario: Outdoor ride without power
- **WHEN** an outdoor ride has average HR 142 and an estimated average power from Strava
- **THEN** the row shows the HR and leaves the power cell blank

#### Scenario: Indoor ride with power
- **WHEN** a `VirtualRide` has average power 212 W
- **THEN** the row shows type `indoor` and 212 W

#### Scenario: Ride without heart rate
- **WHEN** a ride has no average heart rate
- **THEN** the HR cell shows a muted `—`

#### Scenario: Trainer ride shows indoor
- **WHEN** a ride of sport type `Ride` has the trainer flag set
- **THEN** its type cell shows `indoor`, not `road`

#### Scenario: Outdoor ride type
- **WHEN** an outdoor ride has sport type `MountainBikeRide`
- **THEN** its type cell shows `mtb`

#### Scenario: Unknown sport type
- **WHEN** a cached ride has a sport type with no type label
- **THEN** its type cell shows a muted `—`

#### Scenario: Slim columns beside the panel
- **WHEN** the side panel is shown
- **THEN** the rows show date, type, name, distance, moving time and elevation only

### Requirement: Weekly distance chart
When the side panel is not shown (see `feed-panel`), above the table the feed SHALL show total ride distance per week for the last 12 weeks, including the current one. Weeks start on Monday, in the ride's local time. The chart and its stats SHALL cover all cached rides, regardless of search, filters or sort.

The feed SHALL draw the chart in one of three forms, chosen by the terminal height so that the table always keeps at least 10 ride rows when a band is shown:

- **Full band:** a dimmed, rounded border titled `Weekly distance · 12 weeks`, holding the peak label row, a bar chart of 3 to 5 rows (taller terminals get more rows, up to 5), an axis row, and a stats line.
- **Compact band:** the same border and title, holding the peak label row, a 2-row bar chart and the stats line, without the axis row. Used when the full band would leave the table fewer than 10 ride rows.
- **Sparkline line:** no border. A single line with a one-row sparkline, this week's total and the 12-week average. Used when the compact band would leave the table fewer than 10 ride rows.

In the bar chart, each week is one bar, drawn with eighth-block characters, with one blank column between bars. Bars are as wide as the chart's width allows, up to 8 columns. The largest week fills the chart's height, and the other weeks scale relative to it. A week with no rides draws no bar. The bars start in line with the table's date column. On the row above the bars, the largest week's total (for example `74 mi`) SHALL be shown centred over that week's bar, kept within the chart's width. When several weeks tie for largest, the label goes over the most recent of them. When no week has any distance, the row is blank. The axis row SHALL label the first bar with its month, and every later bar whose week contains the first day of a month with that month (`Sep`, `Oct`), leaving out any label that would touch the one before it.

The stats line SHALL show this week's distance, number of rides (`1 ride`, `3 rides`) and moving time (left out when there are no rides this week), how this week compares to the 12-week average as a rounded percentage (`▲ 12% vs avg`, `▼ 41% vs avg`, `±0% vs avg`, left out when the average is zero), and the 12-week average per week (`avg 142.0 km/wk`). Distances follow the `units` setting.

#### Scenario: Gap week
- **WHEN** the athlete did not ride in week 5 of the last 12
- **THEN** the fifth bar is empty, and the others scale relative to the largest week

#### Scenario: Unaffected by filters
- **WHEN** the indoor filter is applied
- **THEN** the chart and its stats still reflect all rides

#### Scenario: Full band on a tall terminal
- **WHEN** the terminal is 40 rows high
- **THEN** the feed shows a bordered band titled `Weekly distance · 12 weeks` with the peak label, a 5-row bar chart, an axis row of month labels and the stats line

#### Scenario: Peak label over the tallest bar
- **WHEN** units are imperial and the largest of the 12 weeks is the ninth, at 74 miles
- **THEN** `74 mi` appears on the row above the bars, centred over the ninth bar, and nowhere to the left of the chart

#### Scenario: Compact band
- **WHEN** the terminal is 24 rows high
- **THEN** the band shows a 2-row bar chart and the stats line, with no axis row, and the table shows at least 10 ride rows

#### Scenario: Sparkline line on a short terminal
- **WHEN** the terminal is 20 rows high
- **THEN** the feed shows the single sparkline line with this week's total and the average, and neither the band nor the table has a border

#### Scenario: Stats line
- **WHEN** this week has 2 rides totalling 84.2 km in 4:12:30 of moving time and the 12-week average is 142.0 km
- **THEN** the stats line reads `this week 84.2 km · 2 rides · 4:12:30 · ▼ 41% vs avg · avg 142.0 km/wk`

#### Scenario: No rides this week
- **WHEN** there are no rides yet this week and the 12-week average is 100 km
- **THEN** the stats line shows `this week 0.0 km · 0 rides · ▼ 100% vs avg`, without a moving time

#### Scenario: Month labels
- **WHEN** the 12 weeks run from mid-September to early December
- **THEN** the axis row shows `Sep` under the first bar, and `Oct`, `Nov` and `Dec` under the bars of the weeks that contain the 1st of those months

#### Scenario: Not shown beside the panel
- **WHEN** the terminal is wide enough for the side panel
- **THEN** no band is shown above the table; the panel's own weekly chart is shown instead

## ADDED Requirements

### Requirement: Sort menu
Pressing `S` in the feed SHALL open a sort menu listing every sortable field in column order: date, type, name, distance, moving time, elevation, average speed, average HR, average power, PR count and relative effort, whether or not the field is shown in the table. The current sort field SHALL be marked with its direction (`▼` or `▲`). `j`/`↓` and `k`/`↑` move through the list, `Enter` sorts by the highlighted field (or reverses the direction when it is already the sort field, as `s` does), and `Esc` closes the menu without changing the sort. Choosing a field keeps the selected ride selected. While the menu is open, other feed keys SHALL NOT act. A sort on a field not shown in the table SHALL be shown in the summary line, as described in "Column sorting". `S` SHALL be listed in the feed's help.

#### Scenario: Sort by a hidden field
- **WHEN** the side panel is shown, so HR is not in the table, and the user presses `S`, moves to `HR` and presses `Enter`
- **THEN** the feed is sorted by HR, highest first, and the summary line shows `sort: HR ▼`

#### Scenario: Reverse from the menu
- **WHEN** the feed is sorted by distance, descending, and the user chooses `Distance` in the menu
- **THEN** the feed is sorted by distance, ascending

#### Scenario: Cancel
- **WHEN** the user opens the menu, moves to `RE` and presses `Esc`
- **THEN** the menu closes and the sort is unchanged

#### Scenario: Selection kept
- **WHEN** the third ride is selected and the user sorts by elevation from the menu
- **THEN** the same ride is still selected, at its new position
