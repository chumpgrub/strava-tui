## MODIFIED Requirements

### Requirement: History contents
The history SHALL show, from top to bottom:
1. a header with the segment's name, its distance (in the configured units) and its average grade
2. a summary line with the number of efforts, the fastest elapsed time with its date, and the coverage note described in "History coverage"
3. a bar chart of the efforts' elapsed times, oldest to newest, described in "History chart"
4. a table of every cached effort on the segment, newest first

The table SHALL have these columns: a marker, date, ride name, elapsed time, average heart rate, average power (indoor rides only; blank for outdoor rides), and the effort's PR/KOM badge as on the Segments tab. The fastest effort SHALL be marked with `★` in the marker column, so it is shown without relying on colour; when several efforts share the fastest time, the earliest is marked. A ride with several efforts on the segment SHALL have a row for each. An effort without an elapsed time SHALL show `—` and SHALL NOT be the fastest. The table SHALL fit the terminal width by truncating the ride name with `…` and dropping average power, then average HR, when needed, and SHALL scroll to keep the selected row visible. `j`/`↓`, `k`/`↑`, `g` and `G` SHALL move the selection.

#### Scenario: Efforts listed newest first
- **WHEN** the cache holds efforts on "Col de Test" from rides on 3 June, 1 September and 20 November 2026
- **THEN** the table lists them in the order 20 November, 1 September, 3 June

#### Scenario: Fastest effort marked
- **WHEN** the efforts' elapsed times are 5:10, 4:32 and 4:50
- **THEN** the 4:32 row is marked `★`, and the summary line shows `fastest 4:32` with its date

#### Scenario: Two efforts in one ride
- **WHEN** a ride passed the segment twice
- **THEN** the table has two rows for that ride

#### Scenario: Power on indoor efforts only
- **WHEN** the segment has efforts from an outdoor ride with Strava's estimated power and from an indoor ride with 230 W
- **THEN** the indoor row shows `230 W` and the outdoor row's power is blank

### Requirement: History chart
The chart SHALL show one vertical bar per effort that has an elapsed time, drawn with block characters, in the order the efforts were ridden, oldest on the left. Bars SHALL be evenly spaced with a blank column between neighbours, whatever the time between the efforts. Efforts without an elapsed time SHALL be left out of the chart.

**Height.** A bar's height SHALL show how much faster the effort was than the slowest effort on the scale: the fastest effort's bar SHALL reach the top of the chart, the slowest's SHALL be the minimal bar (one eighth of a row), and the others SHALL be in between in proportion to their elapsed times, so a faster effort is never shorter than a slower one. The scale SHALL be the same for every bar, whichever bars are in view. When every effort has the same elapsed time, every bar SHALL reach the top. Every effort on the chart SHALL have a visible bar.

**Cap.** The slow end of the scale SHALL be the slowest elapsed time or 1.5× the fastest elapsed time, whichever is less. An effort slower than the cap SHALL be drawn as the minimal bar.

**Labels.** The y axis SHALL be labelled in minutes and seconds with the fastest elapsed time at the top and the slow end of the scale at the bottom. When at least one effort is slower than the cap, the bottom label SHALL be the cap followed by `+` (for example `6:48+`). The x axis row SHALL show the dates of the first and last bars in view, as far as they fit.

**Markers.** The fastest effort (the one marked `★` in the table) SHALL be marked with `★` on a row above its bar, when its bar is in view. The effort selected in the table SHALL be marked with `▲` under its bar, on the x axis row, and the marker SHALL stay visible when it falls on a date label. Neither marker SHALL rely on colour. When the selected effort has no elapsed time, no bar SHALL be marked.

**Window.** When there are more bars than fit in the chart's width, the chart SHALL show the bars that fit and scroll to keep the selected effort's bar in view. It SHALL scroll only when the selection moves out of view, by as little as needed, as the table does. When the history opens, the selected effort's bar SHALL be in view. When the selected effort has no elapsed time, the window SHALL stay where it was.

With fewer than two efforts that have an elapsed time, there SHALL be no chart, and a muted note SHALL say that a chart needs at least two efforts. When the screen is too short for both the chart and at least three table rows, the chart SHALL be left out before the table is cut.

#### Scenario: Bars in the order ridden
- **WHEN** the cache holds efforts on "Col de Test" from 3 June (4:50), 1 September (4:32) and 20 November 2026 (5:10)
- **THEN** the chart shows three bars, left to right for June, September and November, with the September bar tallest and the November bar shortest

#### Scenario: Fastest effort starred
- **WHEN** the efforts' elapsed times are 5:10, 4:32 and 4:50
- **THEN** the 4:32 bar reaches the top of the chart, a `★` is shown above it, and the y axis is labelled `4:32` at the top and `5:10` at the bottom

#### Scenario: Time between efforts not shown
- **WHEN** two efforts were ridden a day apart and a third six months later
- **THEN** the three bars are evenly spaced

#### Scenario: Slow outlier capped
- **WHEN** the efforts' elapsed times are 4:32, 4:40, 4:50 and 20:00
- **THEN** the 20:00 bar is the minimal bar, the bottom label is `6:48+`, and the 4:32, 4:40 and 4:50 bars are clearly different heights

#### Scenario: Equal times
- **WHEN** every effort's elapsed time is 4:32
- **THEN** every bar reaches the top of the chart, and the `★` is above the earliest effort's bar

#### Scenario: Selected effort marked
- **WHEN** the user moves the table selection from the effort of 20 November to the effort of 1 September 2026
- **THEN** the chart's `▲` moves from under the November bar to under the September bar

#### Scenario: Untimed effort selected
- **WHEN** the user selects an effort without an elapsed time
- **THEN** the chart shows no `▲`, and the bars in view do not change

#### Scenario: Window follows the selection
- **WHEN** the segment has 200 timed efforts, the chart fits 45 bars, and the history opens on the newest effort
- **THEN** the chart shows the 45 newest efforts' bars, and pressing `G` to select the oldest effort scrolls the chart to show the 45 oldest, with the `▲` under the leftmost bar

#### Scenario: Window scrolls only when needed
- **WHEN** the selected effort's bar is in the middle of the chart and the user presses `j`
- **THEN** the `▲` moves one bar to the left and the bars in view do not change

#### Scenario: One effort
- **WHEN** the athlete has ridden the segment once
- **THEN** the history shows the header, the summary and one table row, and says a chart needs at least two efforts

#### Scenario: Short terminal
- **WHEN** the terminal is too short for both the chart and three table rows
- **THEN** the chart is left out and the table is shown
