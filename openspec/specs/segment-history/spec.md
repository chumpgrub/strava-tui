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
3. a chart of elapsed time per effort over date, described in "History chart"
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
The chart SHALL plot each effort's elapsed time (y) against its local date (x) as a line through the efforts in date order, on the braille canvas, with the y-axis labelled in minutes and seconds and the x-axis labelled with dates. The effort selected in the table SHALL be marked on the chart, in a way that does not rely on colour. Efforts without an elapsed time SHALL be left out of the chart. With fewer than two efforts that have an elapsed time, there SHALL be no chart, and a muted note SHALL say that a chart needs at least two efforts. When the screen is too short for both the chart and at least three table rows, the chart SHALL be left out before the table is cut.

#### Scenario: Selected effort marked
- **WHEN** the user moves the table selection to the effort of 1 September 2026
- **THEN** the chart's marker moves to that effort's date

#### Scenario: One effort
- **WHEN** the athlete has ridden the segment once
- **THEN** the history shows the header, the summary and one table row, and says a chart needs at least two efforts

#### Scenario: Short terminal
- **WHEN** the terminal is too short for both the chart and three table rows
- **THEN** the chart is left out and the table is shown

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
