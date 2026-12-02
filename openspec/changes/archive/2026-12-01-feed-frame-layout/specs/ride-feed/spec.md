## RENAMED Requirements

- FROM: `### Requirement: Weekly distance sparkline`
- TO: `### Requirement: Weekly distance chart`

## MODIFIED Requirements

### Requirement: Weekly distance chart
Above the table, the feed SHALL show total ride distance per week for the last 12 weeks, including the current one. Weeks start on Monday, in the ride's local time. The chart and its stats SHALL cover all cached rides, regardless of search, filters or sort.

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

### Requirement: Responsive column layout
The table SHALL fit the terminal width without wrapping. When the band is shown, the table SHALL be drawn inside a dimmed, rounded border titled `Rides · <n>`, where `n` is the number of rides listed, and the summary line and the search box SHALL sit inside that border, above the column headers. The table's columns and the selected row's highlight SHALL end inside the border. When the full set of columns does not fit, it SHALL drop columns in this order until the rest fit: type, relative effort, PR count, average power, elevation, average speed, average HR, moving time. Date, name and distance SHALL always be shown. The name SHALL take the remaining width and be truncated with `…`. The table SHALL re-lay itself out when the terminal is resized.

#### Scenario: Narrow terminal
- **WHEN** the terminal is 60 columns wide
- **THEN** no row wraps, date, name and distance are visible, and long names end in `…`

#### Scenario: Resize
- **WHEN** the terminal is widened from 80 to 160 columns
- **THEN** previously hidden columns appear without restarting

#### Scenario: Type dropped first
- **WHEN** the terminal is just too narrow for every column
- **THEN** the type column is hidden and relative effort is still shown

#### Scenario: Table inside its border
- **WHEN** the band is shown and 1,204 rides are listed
- **THEN** the table's border is titled `Rides · 1,204`, and every row, including the selected row's highlight, ends before the border's right edge

#### Scenario: Summary inside the border
- **WHEN** the band is shown and the indoor filter is applied
- **THEN** the `filters: indoor` summary line appears inside the table's border, above the column headers
