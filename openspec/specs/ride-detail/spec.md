# ride-detail Specification

## Purpose

The ride detail screen shows a single cached ride the way the Strava web page does, as far as a terminal allows: a header, then tabs for overview stats, segments and PRs, heart-rate and power zones, and laps and splits. It works from the local cache and degrades cleanly when power, heart rate, GPS or detail data is missing.

## Requirements

### Requirement: Ride header
The ride detail screen SHALL show a header with the ride's name, local date and start time, the ride's type label as shown in the feed's type column followed by its Strava sport type in parentheses (for example `mtb (MountainBikeRide)`, or the sport type alone when it has no type label), bike name (or "no bike", or "unknown bike" when the gear ID isn't cached), and the recording device name when Strava provides one. The header SHALL NOT show an indoor/outdoor icon. The header SHALL render from the cached summary alone, before any detail has loaded.

#### Scenario: Header before detail loads
- **WHEN** the user opens a ride whose detail is not cached and the network is slow
- **THEN** the header shows the name, date, time, type, sport type and bike immediately, and the device name appears once the detail has loaded

#### Scenario: Ride without a bike
- **WHEN** a ride has no gear ID
- **THEN** the header shows "no bike"

#### Scenario: Type in the header
- **WHEN** the user opens a virtual ride
- **THEN** the header shows `indoor (VirtualRide)` and no 🏠 or 🚴 icon

### Requirement: Tabs and keys
The screen SHALL show a tab bar with six tabs in this order: Overview, Map, Charts, Segments, Zones, Laps. The active tab SHALL be highlighted and also marked in a way that does not rely on colour. The screen SHALL support these keys:

| Key | Action |
|---|---|
| `1`–`6` | Switch to that tab |
| `Tab` / `Shift+Tab` | Next / previous tab, wrapping around |
| `j` / `↓`, `k` / `↑` | Move the selection in the active tab's table, or in the segment history's effort table |
| `g` / `G` | Jump to the first / last row of the active tab's table (or the segment history's effort table), or on the Charts and Map tabs move the cursor to the start / end |
| `h` / `←`, `l` / `→` | On the Charts and Map tabs, move the cursor one chart column left / right |
| `H` / `L` | On the Charts tab, move the cursor ten columns left / right; on the Map tab, pan west / east |
| `J` / `K` | On the Map tab, pan south / north |
| `+` / `=`, `-` | On the Map tab, zoom in / out |
| `0` | On the Map tab, reset zoom and pan |
| `c` | On the Map tab, cycle the route colour |
| `x` | On the Charts tab, toggle the x axis between distance and time |
| `s` | On the Laps tab, toggle between laps and splits |
| `Enter` | On the Segments tab, open the selected segment's history, as described in `segment-history` |
| `r` | Refetch this ride's detail and streams (in addition to starting a sync) |
| `o` | Open the ride's Strava page in the browser |
| `e` | Export the ride as a GPX file, as described in `gpx-export` |
| `Esc` | Close the segment history when it is open; otherwise return to the feed |

A ride SHALL always open on the Overview tab, with the chart cursor at the start of the ride, the x axis set to distance, the route uncoloured and the map at 1×. The cursor is shared by the Charts and Map tabs. The cursor position, x axis, route colour, zoom and pan SHALL be kept when switching tabs within the same ride. After `e`, the screen SHALL show, on one line below the tab bar, the path of the saved file or why nothing was saved; the line SHALL stay until the next key press. The help overlay SHALL list these keys when it is opened on the ride detail screen. When the segment history is not open, `Esc` SHALL return to the feed with the same selection, search, filters and scroll position as before the ride was opened.

#### Scenario: Number keys switch tabs
- **WHEN** the ride is on the Overview tab and the user presses `4`
- **THEN** the Segments tab is shown and marked active

#### Scenario: Tab wraps around
- **WHEN** the Laps tab is active and the user presses `Tab`
- **THEN** the Overview tab becomes active

#### Scenario: Help on ride detail
- **WHEN** the user presses `?` on the ride detail screen
- **THEN** the overlay lists the global keys and the ride keys above

#### Scenario: Back to feed
- **WHEN** the user opens the 40th ride, switches to the Zones tab and presses `Esc`
- **THEN** the feed shows the 40th ride selected, with the scroll position and filters as before

#### Scenario: Cursor kept across tabs
- **WHEN** the user moves the chart cursor to 30 km, switches to the Segments tab, then presses `3`
- **THEN** the Charts tab shows the cursor at 30 km

#### Scenario: Cursor shared with the map
- **WHEN** the user moves the chart cursor to 30 km on the Charts tab, then presses `2`
- **THEN** the Map tab shows the cursor marker at the point of the route at 30 km

#### Scenario: Map state kept across tabs
- **WHEN** the user colours the route by heart rate and zooms to 4× on the Map tab, switches to the Overview tab, then presses `2`
- **THEN** the Map tab is still coloured by heart rate at 4×

#### Scenario: Export with e
- **WHEN** the ride's streams are cached with a GPS track and the user presses `e`
- **THEN** the GPX file is written and the screen shows its path, for example `Saved GPX to ~/Downloads/2026-11-20-hilly-loop-1.gpx`

#### Scenario: Export message cleared
- **WHEN** the export message is shown and the user presses `3`
- **THEN** the Charts tab is shown and the export message is gone

#### Scenario: Esc closes the segment history first
- **WHEN** the segment history is open on the Segments tab and the user presses `Esc`
- **THEN** the Segments table is shown again, and a second `Esc` returns to the feed

### Requirement: Detail loading and error states
While a ride's detail or streams are being fetched, every tab that needs them SHALL show a loading indicator, and the Overview SHALL show every stat that the cached summary provides. When a fetch fails, the affected tabs SHALL show a short reason (offline, rate-limited until a given time, not signed in, or a server error) and that `r` retries. When Strava reports that the ride no longer exists, the screen SHALL say the ride was deleted on Strava, the ride SHALL be removed from the cache, and `Esc` SHALL return to the feed. Cached detail SHALL be shown without waiting for a background refresh.

#### Scenario: First open while online
- **WHEN** the user opens a ride that has never been opened and the network is available
- **THEN** the Overview shows summary stats at once, the Segments tab shows a loading indicator, and both fill in once the detail arrives

#### Scenario: First open while offline
- **WHEN** the user opens a ride with no cached detail and the network is unavailable
- **THEN** the Overview shows summary stats, and the Segments, Zones and Laps tabs say the detail couldn't be loaded because the app is offline and that `r` retries

#### Scenario: Rate limited
- **WHEN** Strava has returned HTTP 429 with a reset time of 10:15 and the user opens an uncached ride
- **THEN** the detail tabs say the rate limit is reached until 10:15

#### Scenario: Deleted ride
- **WHEN** the user opens a ride and the detail request fails with not found
- **THEN** the screen says the ride was deleted on Strava, and after `Esc` the ride is no longer in the feed

#### Scenario: Cached detail offline
- **WHEN** a ride's detail and streams were cached earlier and the network is now unavailable
- **THEN** every tab renders from the cache with no error shown

### Requirement: Overview tab
The Overview tab SHALL show a stats grid with: distance, moving time, elapsed time, elevation gain, average and max speed, average and max heart rate, calories, and relative effort. For indoor rides (sport type `VirtualRide` or the trainer flag set), it SHALL also show average power, normalized power, max power, intensity factor and TSS, as defined in `ride-metrics`, with TSS labelled as an estimate. Outdoor rides SHALL NOT show power stats, even when Strava provides estimated power. Any stat that is unavailable SHALL render as a muted `—`, never as `0`, `NaN` or `undefined`. Units and number formats SHALL match the feed's, except that distance SHALL show two decimal places, as Strava shows a ride's distance (for example `4.64 mi`).

When the screen is at least 100 columns wide and the ride has a route (as defined in `route-map`), the tab SHALL show a small route map to the right of the stats grid, one column apart from it. The map SHALL be a third of the screen width, at most 40 columns, and as tall as the stats grid at its reduced width. It SHALL be uncoloured, with start and finish markers and no cursor. It SHALL be omitted, without a note, when the screen is narrower, when the ride has no route, or when the grid is fewer than 4 rows tall. Once the `latlng` stream arrives, the map SHALL be redrawn from it.

Below the grid, the tab SHALL show an elevation profile: an area chart of altitude against distance, the full width of the screen and 5 rows high, with the maximum and minimum elevation labelled in the configured units. The profile SHALL be omitted, without a note, when the ride has no altitude or distance stream, when its streams are still loading, or when the terminal leaves fewer than 3 rows for it, in which case it SHALL shrink to fit down to that minimum. Below the profile, the tab SHALL show the ride's description, wrapped to the screen width, or nothing when it has none.

#### Scenario: Outdoor ride
- **WHEN** an outdoor ride with heart rate and Strava-estimated power is opened
- **THEN** the grid shows heart rate and no power, NP, IF or TSS stats

#### Scenario: Indoor ride with FTP
- **WHEN** a `VirtualRide` with a watts stream is opened and the effective FTP is 250 W
- **THEN** the grid shows average, normalized and max power, IF and TSS, and TSS is marked as an estimate

#### Scenario: Indoor ride without FTP
- **WHEN** an indoor ride with a watts stream is opened and no FTP is known
- **THEN** NP is shown, IF and TSS show `—`, and a muted note says to set FTP on Strava or with the `ftp` config key

#### Scenario: Missing heart rate
- **WHEN** a ride has no heart-rate data
- **THEN** average and max HR show a muted `—`

#### Scenario: Elevation profile
- **WHEN** an outdoor ride with altitude and distance streams, ranging from 112 m to 486 m, is opened with metric units
- **THEN** an elevation profile appears below the stats grid, labelled `486 m` at the top and `112 m` at the bottom

#### Scenario: Trainer ride without altitude
- **WHEN** an indoor trainer ride with no altitude stream is opened
- **THEN** the Overview shows no elevation profile and no note about it

#### Scenario: Route map beside the grid
- **WHEN** an outdoor ride with a summary polyline is opened in a 120-column terminal
- **THEN** a 40-column route map with start and finish markers appears to the right of the stats grid, before the streams have loaded

#### Scenario: Narrow terminal
- **WHEN** an outdoor ride with a route is opened in an 80-column terminal
- **THEN** the Overview shows no route map and no note about it

### Requirement: Map tab
The Map tab SHALL show the ride's route, as defined in `route-map`, using the full width of the screen and the height left after one readout line above it and one legend line below it. The readout line SHALL be the same as the Charts tab's readout at the cursor. The legend line SHALL show the start and finish markers and what they mean, the zoom level (for example `4×`), and the colour metric: either `colour: none` with a hint that `c` changes it, or the metric's name with its low value, the 6 gradient steps and its high value in the configured units. The map SHALL be redrawn when the terminal is resized, keeping its zoom and centre.

#### Scenario: Outdoor ride
- **WHEN** an outdoor ride with a `latlng` stream is opened on the Map tab
- **THEN** the route fills the map area with `▶` at the start and `■` at the finish, and the legend shows `colour: none` and `1×`

#### Scenario: Resize
- **WHEN** the Map tab is at 4× and the terminal is resized
- **THEN** the map is redrawn at the new size, still at 4× with the same centre

### Requirement: Map colour
`c` SHALL cycle the route colour through none, speed, heart rate, power and grade, in that order, wrapping back to none and skipping metrics that are unavailable for the ride. Power SHALL be offered only for indoor rides. When the route is not matched to stream samples, `c` SHALL leave the route uncoloured and the legend SHALL say that colour needs the ride's streams.

#### Scenario: Cycle on an outdoor ride
- **WHEN** an outdoor ride with speed, heart-rate and grade streams is on the Map tab and the user presses `c` four times
- **THEN** the route is coloured by speed, then heart rate, then grade, then is uncoloured again

#### Scenario: Legend
- **WHEN** the route is coloured by heart rate with a range of 112–171 bpm
- **THEN** the legend shows `Heart rate`, `112 bpm`, the 6 gradient steps and `171 bpm`

#### Scenario: Ride without a heart-rate monitor
- **WHEN** an outdoor ride has no heart-rate stream and the user cycles the colour
- **THEN** heart rate is skipped

### Requirement: Map zoom and pan
On the Map tab, `+` and `=` SHALL zoom in, `-` SHALL zoom out, `H`, `J`, `K` and `L` SHALL pan west, south, north and east, and `0` SHALL reset the view, as defined in `route-map`. Zoom keys at a limit and pan keys at the route's edge SHALL do nothing.

#### Scenario: Zoom in on a climb
- **WHEN** the user presses `+` twice on the Map tab
- **THEN** the map is at 4× around the same centre and the legend shows `4×`

#### Scenario: Reset
- **WHEN** the map is at 8× and panned, and the user presses `0`
- **THEN** the map shows the whole route at 1×

### Requirement: Map cursor
When the route is matched to stream samples, the Map tab SHALL show the shared cursor as a marker at the cursor sample's point. `h`/`←` and `l`/`→` SHALL move the cursor by the same step that one column is on the Charts tab at the same terminal width and x axis, and `g`/`G` SHALL move it to the start and end of the ride. The readout line SHALL update as the cursor moves. When the cursor moves outside the current view, the view SHALL re-centre on the cursor at the same zoom. When the cursor sample has no valid point, the marker SHALL be hidden and the readout SHALL still update. When the route is not matched to samples, no cursor marker SHALL be shown and the cursor keys SHALL do nothing.

#### Scenario: Move along the route
- **WHEN** the Map tab shows the cursor at the start and the user presses `l` five times
- **THEN** the cursor marker moves along the route, and the Charts tab then shows the cursor five columns from the start

#### Scenario: Cursor leaves a zoomed view
- **WHEN** the map is at 16× and the user moves the cursor past the edge of the view
- **THEN** the view re-centres on the cursor and stays at 16×

#### Scenario: Polyline only
- **WHEN** a ride's streams haven't loaded and its route comes from the summary polyline
- **THEN** no cursor marker is shown and `l` does nothing

### Requirement: Map loading and missing data
When the ride has a route from a polyline but its streams have not been fetched, the Map tab SHALL draw that route at once and the legend SHALL say the streams are loading, or give the reason they failed and that `r` retries. When the ride has no route and its streams are still being fetched, the tab SHALL show a loading indicator, and when that fetch failed, the same reason and `r` hint as the other detail tabs. When the streams were fetched and the ride still has no route, the tab SHALL show a muted note: "Indoor ride — no route" for indoor rides, or that the ride has no GPS route for outdoor rides. None of these states SHALL be shown as a broken or empty map. When the terminal is too small to draw the map, the tab SHALL show a muted note saying so.

#### Scenario: Trainer ride
- **WHEN** an indoor trainer ride with no GPS is opened on the Map tab
- **THEN** a muted note says "Indoor ride — no route"

#### Scenario: Zwift ride
- **WHEN** a `VirtualRide` with a `latlng` stream for a virtual course is opened on the Map tab
- **THEN** the virtual route is drawn like any other route

#### Scenario: Offline with a summary polyline
- **WHEN** the user opens a ride with no cached streams while offline, and the ride has a summary polyline
- **THEN** the Map tab draws the route uncoloured, and the legend says the streams couldn't be loaded because the app is offline and that `r` retries

#### Scenario: Offline without any route
- **WHEN** the user opens an outdoor ride with no cached streams and no summary polyline while offline
- **THEN** the Map tab says the streams couldn't be loaded because the app is offline and that `r` retries

### Requirement: Charts tab
The Charts tab SHALL show stacked charts of the ride's streams against a shared x axis, in this order: elevation (area chart), speed, heart rate, power, and cadence (line charts). Each chart SHALL appear only when its stream exists and has usable values. Power SHALL be charted only for indoor rides. Each chart SHALL be labelled with its name and show its maximum and minimum in the configured units (`m`/`ft`, `km/h`/`mph`, `bpm`, `W`, `rpm`). The x axis SHALL be distance by default, in km or mi, with tick labels under the last chart. With `x`, it SHALL switch to elapsed time, in `h:mm`. On the time axis, pauses longer than 30 seconds SHALL be shown as gaps rather than joined lines. When the ride has no distance stream, the x axis SHALL be time, and `x` SHALL show a muted note that distance isn't available.

The charts SHALL share the available height equally, each at least 3 rows high plus its label. When not all of them fit, the lowest charts in the order above SHALL be left out, and a muted note SHALL say how many charts are hidden and that a taller terminal shows them. The charts SHALL resize when the terminal is resized.

#### Scenario: Outdoor ride with HR
- **WHEN** an outdoor ride with altitude, distance, speed, heart-rate and cadence streams and a Strava-estimated watts stream is opened on the Charts tab
- **THEN** elevation, speed, heart rate and cadence charts are shown against distance, and no power chart

#### Scenario: Indoor ride with power
- **WHEN** a `VirtualRide` with heart-rate, watts and cadence streams and no altitude stream is opened on the Charts tab
- **THEN** speed, heart rate, power and cadence charts are shown, and no elevation chart

#### Scenario: Toggle to time
- **WHEN** the Charts tab shows a 2-hour ride against distance and the user presses `x`
- **THEN** the charts are redrawn against elapsed time with tick labels such as `0:30` and `1:00`

#### Scenario: Café stop on the time axis
- **WHEN** a ride has a 20-minute pause and the x axis is time
- **THEN** every chart is blank over those 20 minutes

#### Scenario: Short terminal
- **WHEN** five charts are available and the terminal leaves room for only three
- **THEN** elevation, speed and heart rate are shown, and a muted note says two charts are hidden

### Requirement: Chart cursor and readout
The Charts tab SHALL show a vertical cursor at one position on the x axis, marked across every chart in a way that does not rely on colour alone, plus a marker on the x-axis row. Above the charts, a readout line SHALL show the distance and elapsed time at the cursor, then each charted stream's value there in the configured units, with a muted `—` for a missing value. The cursor SHALL stay on the same sample of the ride when the x axis is toggled or the terminal is resized. It SHALL stop at the first and last column instead of wrapping.

#### Scenario: Move the cursor
- **WHEN** the cursor is at the start of the ride and the user presses `l` five times
- **THEN** the cursor is five columns to the right and the readout shows the values for that position

#### Scenario: Readout values
- **WHEN** the cursor is at a sample at 12.4 km and 0:42:10 with 215 m, 28.3 km/h, 152 bpm and 88 rpm, with metric units
- **THEN** the readout shows `12.4 km`, `0:42:10`, `215 m`, `28.3 km/h`, `152 bpm` and `88 rpm`

#### Scenario: Stop at the end
- **WHEN** the user presses `G` and then `l`
- **THEN** the cursor stays on the last column

#### Scenario: Cursor survives axis toggle
- **WHEN** the cursor is at 30 km and the user presses `x`
- **THEN** the cursor is at the elapsed time of the sample at 30 km

### Requirement: Charts loading and missing data
While a ride's streams are being fetched, the Charts tab SHALL show a loading indicator. When the streams fetch failed, it SHALL show the same reason and `r` hint as the other detail tabs. When streams were fetched and none can be charted, for example for a manual activity, it SHALL show a muted note that the ride has no stream data to chart. None of these states SHALL be shown as a broken or empty chart.

#### Scenario: Streams loading
- **WHEN** the user opens an uncached ride and switches to the Charts tab before its streams arrive
- **THEN** a loading indicator is shown, and the charts replace it once the streams arrive

#### Scenario: Manual activity
- **WHEN** a ride whose streams were fetched but are empty is opened on the Charts tab
- **THEN** a muted note says there is no stream data to chart

#### Scenario: Offline without cached streams
- **WHEN** the user opens a ride with no cached streams while offline and switches to the Charts tab
- **THEN** the tab says the streams couldn't be loaded because the app is offline and that `r` retries

### Requirement: Segments tab
The Segments tab SHALL list the ride's segment efforts in the order they occurred, with these columns: badge, segment name, distance, average grade, elapsed time, average heart rate, and average power (indoor rides only; blank for outdoor rides). The badge SHALL show `PR` for a personal-record rank of 1, `2nd` or `3rd` for ranks 2 and 3, and 🏆 with the rank for a KOM/QOM rank from 1 to 10; when an effort has both, both SHALL show. The table SHALL fit the terminal width by truncating the segment name with `…` and dropping average power, then average HR, then average grade, when needed. It SHALL scroll to keep the selected row visible. Above the table, the tab SHALL show the number of efforts and the number of PRs. When the ride has no segment efforts, the tab SHALL say so. `Enter` SHALL open the selected segment's history in place of the table, as described in `segment-history`; closing it SHALL show the table again with the same selection and scroll position.

#### Scenario: PR badges
- **WHEN** a ride has efforts with PR ranks 1, 3 and none
- **THEN** their badges are `PR`, `3rd` and blank, and the summary counts 1 PR

#### Scenario: KOM rank
- **WHEN** an effort has a KOM rank of 4 and a PR rank of 1
- **THEN** its badge shows both `PR` and 🏆 4

#### Scenario: Indoor ride without segments
- **WHEN** a `VirtualRide` has no segment efforts
- **THEN** the Segments tab says the ride has no segments

#### Scenario: Enter opens the history
- **WHEN** the Segments tab has "Col de Test" selected and the user presses `Enter`
- **THEN** the tab shows the history of "Col de Test" in place of the table

#### Scenario: Table kept after the history
- **WHEN** the user selects the 12th effort, opens its history and presses `Esc`
- **THEN** the Segments table shows the 12th effort selected, scrolled as before

### Requirement: Zones tab
The Zones tab SHALL show time in heart-rate zones for any ride with a heart-rate stream, and time in power zones for indoor rides with a watts stream, as defined in `ride-metrics`. Each zone SHALL be one row with the zone number, its range, a horizontal bar scaled to the largest zone, the time spent, and the share of the total as a percentage. When a section cannot be computed, it SHALL be replaced by a muted note saying why: no heart-rate data, no heart-rate zones set on Strava, no power data, or no FTP. Outdoor rides SHALL show no power section.

#### Scenario: Indoor ride with HR and power
- **WHEN** an indoor ride with heart-rate and watts streams is opened, and zones and FTP are known
- **THEN** the Zones tab shows heart-rate zone bars, then power zone bars

#### Scenario: Ride without a heart-rate monitor
- **WHEN** an outdoor ride has no heart-rate stream
- **THEN** the Zones tab shows only a muted note saying there is no heart-rate data

#### Scenario: Zone row
- **WHEN** 18 minutes of a 60-minute ride were in HR zone 2 (120–145 bpm)
- **THEN** zone 2's row shows `120–145`, a bar, `18:00` and `30%`

### Requirement: Laps tab
The Laps tab SHALL show either the lap table or the splits table, starting with laps, and `s` SHALL toggle between them. The current view SHALL be named above the table. The lap table SHALL have one row per lap with: lap number, distance, moving time, average speed, elevation gain, average heart rate, and average power (indoor rides only). The splits table SHALL have one row per split, as defined in `ride-metrics`, with: split number, distance, moving time, average speed, elevation change, and average heart rate. Missing values SHALL render as a muted `—`. When there are no splits (no distance or time stream), the splits view SHALL say so.

#### Scenario: Toggle to splits
- **WHEN** the Laps tab shows laps and the user presses `s`
- **THEN** the splits table is shown, titled "Splits (km)" when units are metric

#### Scenario: Single lap
- **WHEN** a ride was recorded without pressing the lap button
- **THEN** the lap table shows one lap covering the whole ride

#### Scenario: Trainer ride without distance
- **WHEN** an indoor trainer ride has no distance stream
- **THEN** the splits view says no splits are available
