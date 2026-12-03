# segment-history Specification

## Purpose

Shows every cached effort the athlete has made on one segment, plotted over time and listed in a table, so they can see how their times on it have changed. It is opened from a ride's Segments tab and reads only the local cache.

## Requirements

### Requirement: Opening and closing the history
Pressing `Enter` on a row of the Segments tab SHALL replace the table with the history of that row's segment, below the tab bar. `Esc` SHALL close the history and show the Segments table again. Switching to another tab SHALL also close it, so that returning to the Segments tab shows the table. When the history opens, the selected row of its effort table SHALL be the effort from the current ride that was selected in the Segments table.

#### Scenario: Current effort selected
- **WHEN** the user opens the history of "Col de Test" from the ride "Hilly Loop" of 20 November 2026
- **THEN** the history's effort table has that ride's effort selected

#### Scenario: Switching tabs closes the history
- **WHEN** the history is open and the user presses `3`, then `4`
- **THEN** the Charts tab is shown, then the Segments table (not the history)

### Requirement: History contents
The history SHALL show, from top to bottom:
1. a header with the segment's name, its distance (in the configured units) and its average grade
2. a summary line with the number of efforts, the fastest elapsed time with its date, and the coverage note described in "History coverage"
3. a bar chart of the efforts' elapsed times, oldest to newest, described in "History chart"
4. a table of every cached effort on the segment, newest first

Below the summary line, when the terminal is wide enough, a segment panel SHALL run down the right side next to the chart and the table, as described in "History segment panel". The chart and the table SHALL then fit the width left of the panel.

The chart and the table SHALL be drawn together inside a rounded border titled `Efforts`, with the title set into the border's top edge. The border lines and the title SHALL be dimmed. The selected row's highlight SHALL stay inside the border.

**Spacing.** When there's room, one blank line SHALL separate the summary line from the `Efforts` frame and the segment panel beside it, and one blank line inside the `Efforts` frame SHALL separate the chart's date axis row from the table's header row. The blank line inside the frame SHALL be shown only when the chart is drawn, not under the note that a chart needs at least two efforts. When there is a chart, a blank line SHALL be shown only when, with it, the chart keeps its full height of 8 rows (the `★` row and 7 bar rows, above the axis row); as the height shrinks, the blank line between the chart and the table SHALL go first, then the blank line above the frames, and only then SHALL the chart lose rows. When there is no chart, the blank line above the frames SHALL be shown only when the table still gets at least 3 rows with it.

The table SHALL have these columns: a marker, date, ride name, elapsed time, average heart rate, average power (indoor rides only; blank for outdoor rides), and the effort's PR/KOM badge as on the Segments tab. The fastest effort SHALL be marked with `★` in the marker column, so it is shown without relying on colour; when several efforts share the fastest time, the earliest is marked. A ride with several efforts on the segment SHALL have a row for each. An effort without an elapsed time SHALL show `—` and SHALL NOT be the fastest. The table SHALL fit its width by truncating the ride name with `…` and dropping average power, then average HR, when needed, and SHALL scroll to keep the selected row visible. `j`/`↓`, `k`/`↑`, `g` and `G` SHALL move the selection.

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

#### Scenario: Efforts framed
- **WHEN** the history is open
- **THEN** the chart and the table are inside a dimmed rounded border with `Efforts` in its top edge, and the selected row's highlight ends before the border

#### Scenario: Panel beside the chart and table
- **WHEN** the history is open in a terminal 100 columns wide
- **THEN** the segment panel is on the right, with the `Elevation` frame above the `Map` frame, and the `Efforts` frame is on its left, narrower than without the panel

#### Scenario: Space above the frames and below the chart
- **WHEN** the history of a segment with three timed efforts is open in a 120×40 terminal
- **THEN** a blank line separates the summary line from the tops of the `Efforts`, `Elevation` and `Map` frames, which are level, and a blank line inside the `Efforts` frame separates the chart's date axis from the table's header row

#### Scenario: No space on a short terminal
- **WHEN** the same history is open in an 80×24 terminal
- **THEN** the `Efforts` frame starts directly under the summary line, the table's header row is directly under the chart's date axis, and the chart is as tall as before

#### Scenario: Space between the chart and the table goes first
- **WHEN** the history is open with a chart, and the screen is one row shorter than the chart at its full height and both blank lines need
- **THEN** the blank line above the frames is shown, the table's header row is directly under the chart's date axis, and the chart keeps its full height

#### Scenario: Space above the frames goes before the chart shrinks
- **WHEN** the history is open with a chart, and the screen is one row shorter than the chart at its full height and the blank line above the frames need
- **THEN** neither blank line is shown, and the chart keeps its full height

#### Scenario: No space under the note
- **WHEN** the athlete has ridden the segment once and the history is open in a 120×40 terminal
- **THEN** a blank line separates the summary line from the `Efforts` frame, and the table's header row is directly under the note that a chart needs at least two efforts

### Requirement: History chart
The chart SHALL show one vertical bar per effort that has an elapsed time, drawn with block characters, in the order the efforts were ridden, oldest on the left. Bars SHALL be evenly spaced with a blank column between neighbours, whatever the time between the efforts. Efforts without an elapsed time SHALL be left out of the chart.

**Height.** A bar's height SHALL show how much faster the effort was than the slowest effort on the scale: the fastest effort's bar SHALL reach the top of the chart, the slowest's SHALL be the minimal bar (one eighth of a row), and the others SHALL be in between in proportion to their elapsed times, so a faster effort is never shorter than a slower one. The scale SHALL be the same for every bar, whichever bars are in view. When every effort has the same elapsed time, every bar SHALL reach the top. Every effort on the chart SHALL have a visible bar.

**Cap.** The slow end of the scale SHALL be the slowest elapsed time or 1.5× the fastest elapsed time, whichever is less. An effort slower than the cap SHALL be drawn as the minimal bar.

**Labels.** The y axis SHALL be labelled in minutes and seconds with the fastest elapsed time at the top and the slow end of the scale at the bottom. When at least one effort is slower than the cap, the bottom label SHALL be the cap followed by `+` (for example `6:48+`). The x axis row SHALL show the dates of the first and last bars in view, as far as they fit.

**Markers.** The fastest effort (the one marked `★` in the table) SHALL be marked with `★` on a row above its bar, when its bar is in view. The effort selected in the table SHALL be marked with `▲` under its bar, on the x axis row, and the marker SHALL stay visible when it falls on a date label. Neither marker SHALL rely on colour. When the selected effort has no elapsed time, no bar SHALL be marked.

**Window.** When there are more bars than fit in the chart's width, the chart SHALL show the bars that fit and scroll to keep the selected effort's bar in view. It SHALL scroll only when the selection moves out of view, by as little as needed, as the table does. When the history opens, the selected effort's bar SHALL be in view. When the selected effort has no elapsed time, the window SHALL stay where it was.

With fewer than two efforts that have an elapsed time, there SHALL be no chart, and a muted note SHALL say that a chart needs at least two efforts. When the screen is too short for the chart at its full height, the blank lines described under **Spacing** in "History contents" SHALL be left out before the chart loses rows. When the screen is too short for both the chart and at least three table rows, the chart SHALL be left out before the table is cut.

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

### Requirement: History segment panel
The segment panel SHALL show the segment's elevation profile at the top and, below it, a map of the segment as ridden on the ride of the effort selected in the table. The map SHALL update when the selection moves to an effort from another ride, and when two efforts are from the same ride it SHALL show the selected one. The profile describes the segment, not one ride, and SHALL stay the same as the selection moves. The panel SHALL read only the local cache and SHALL NOT send any request to Strava. An effort's part of its ride SHALL be the samples from the effort's start index to its end index in the ride's streams.

**Frames.** The profile and the map SHALL each be drawn inside its own rounded border, like the chart and table's, titled `Elevation` and `Map`. The borders' rows and columns come out of the panel's.

**Map.** The map SHALL show the ride's route around the segment, not the whole ride: the segment SHALL be framed with surrounding route on each side about as large as the segment itself, and at least 500 m, so short segments still show their approach. The segment SHALL be drawn in the accent colour and the rest of the route dimmed. The segment's start SHALL be marked `▶` and its finish `■`, and when both fall in the same cell, `◆`. The ride's own start and finish SHALL NOT be marked. The map SHALL be static: it SHALL NOT zoom or pan, and the history's keys SHALL keep their current meanings.

**Elevation profile.** The profile SHALL plot altitude against distance from the segment's start to its finish, as a filled area, using only the segment's samples. It SHALL be drawn from one effort on the segment: of the efforts whose ride has altitude and distance data for the segment, the one with the most samples per metre over the segment, and the most recent of those on a tie. Altitudes SHALL be shown relative to the segment's start, in the configured units: the bottom label SHALL be the lowest point (`0 m` when the segment never drops below its start, or a negative value when it does) and the top label the top of the scale with a `+` (for example `+42 m`). The scale SHALL span at least 10 m, so a nearly flat segment is drawn nearly flat; its top is then 10 m above the lowest point rather than the highest point.

**Missing data.** When no effort on the segment has altitude and distance data, a muted note SHALL say the segment has no elevation data, in place of the profile. When the selected ride has no GPS route, a muted note SHALL say so in place of the map. When the selected ride's streams aren't cached, or the effort's start and end indices are missing or don't fit the ride's streams, a muted note SHALL say the segment can't be shown for this ride, in place of the map. Each part SHALL be shown when its own data is present, whatever the other has. When streams are saved while the history is open, the panel SHALL update without a key press: the map when they are the selected ride's, and the profile when they give an effort with more samples per metre.

**Fitting.** The panel SHALL be shown only when the terminal leaves the chart and table at least 50 columns beside it, and SHALL be left out before the chart or the table is narrowed further. It SHALL take the rows below the summary line, and below the blank line under it when that is shown, so its top is level with the `Efforts` frame's and it never takes rows from the table. When those rows, less the borders, are too few for both the profile and the map, the profile SHALL be left out first, then the whole panel. The panel SHALL be shown whether or not the chart is, including when the segment has a single effort.

#### Scenario: Segment highlighted in its surroundings
- **WHEN** the user opens the history of "Col de Test" from "Hilly Loop", and the segment is a 1.5 km stretch in the middle of the ride
- **THEN** the panel's map shows the segment in the accent colour with dimmed route before and after it, `▶` at the segment's start and `■` at its finish, and does not show the whole ride

#### Scenario: Short segment keeps its approach
- **WHEN** the segment is 300 m long
- **THEN** the map shows at least 500 m of the route on each side of it, where the ride has it

#### Scenario: Loop segment
- **WHEN** the segment starts and finishes at the same place
- **THEN** its start and finish are marked with one `◆`

#### Scenario: Map follows the selection, profile stays
- **WHEN** the user moves the table selection from the effort of 20 November to the effort of 1 September 2026, from a different ride
- **THEN** the panel's map shows the 1 September ride with the segment highlighted, and the profile does not change

#### Scenario: Elevation profile of the segment
- **WHEN** the profile's effort climbs steadily from 351 m at the segment's start to 393 m at its finish
- **THEN** the profile shows that climb from left to right, labelled `+42 m` at the top and `0 m` at the bottom

#### Scenario: Profile from the densest data
- **WHEN** one effort's ride recorded 25 samples over the 800 m segment and another's recorded 200
- **THEN** the profile is drawn from the effort with 200 samples, whichever effort is selected

#### Scenario: Flat segment drawn flat
- **WHEN** the segment's altitude varies by 3 m from start to finish
- **THEN** the profile is labelled `+10 m` at the top and `0 m` at the bottom, and the filled area stays in the lower part of the plot

#### Scenario: Static map
- **WHEN** the panel is shown and the user presses `+`, `-`, `←` or `→`
- **THEN** the panel's map does not change, and the selection stays where it was

#### Scenario: Ride without GPS
- **WHEN** the selected effort is from a ride with no GPS route
- **THEN** the profile is shown, and a muted note in place of the map says the ride has no GPS route

#### Scenario: Streams not cached
- **WHEN** the selected effort's ride has no cached streams, and another effort's ride has
- **THEN** the profile is shown, a muted note in place of the map says the segment can't be shown for this ride, and no request is sent

#### Scenario: No elevation data
- **WHEN** no effort's ride on the segment has altitude data
- **THEN** a muted note in place of the profile says the segment has no elevation data, and the map is shown as usual

#### Scenario: Streams arrive while open
- **WHEN** the map shows the note for an uncached ride, and the stream backfill then saves that ride's streams
- **THEN** the panel shows the segment's map on that ride without a key press

#### Scenario: Narrow terminal
- **WHEN** the terminal is too narrow to leave 50 columns beside the panel
- **THEN** the panel is left out, and the chart and table use the full width as before

#### Scenario: Single effort
- **WHEN** the athlete has ridden the segment once
- **THEN** the panel shows that ride's segment, next to the note that a chart needs at least two efforts

### Requirement: History coverage
The history SHALL be built only from the local cache, and opening it SHALL NOT send any request to Strava. Because efforts are cached only for rides whose detail has been fetched, the summary line SHALL say how many cached rides still have no detail when there are any, for example `· 140 rides not loaded yet`. When every cached ride has its detail, the note SHALL be left out.

#### Scenario: Offline
- **WHEN** the app is offline and the user opens a segment's history
- **THEN** the history is shown from the cache and no request is sent

#### Scenario: Rides still lacking detail
- **WHEN** 800 rides are cached and 140 of them have no detail
- **THEN** the summary line includes `140 rides not loaded yet`

#### Scenario: Full coverage
- **WHEN** every cached ride has its detail
- **THEN** the summary line has no coverage note

### Requirement: Live history updates
While the history is open, it SHALL show efforts on the segment from rides whose detail is saved after it was opened, by the background detail backfill or any other fetch, within one second of the save, without a key press. The coverage note SHALL update with it. The selected effort SHALL stay selected when rows are added.

#### Scenario: Backfill adds an effort
- **WHEN** the history of "Col de Test" is open and the backfill saves the detail of an older ride with an effort on it
- **THEN** within a second the effort appears in the table and on the chart, the rides-not-loaded count goes down by one, and the selection stays on the same effort
