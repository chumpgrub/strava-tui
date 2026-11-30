## REMOVED Requirements

### Requirement: Map placeholder
**Reason**: The Map tab now shows the route map.
**Migration**: See the new "Map tab" requirements below.

## MODIFIED Requirements

### Requirement: Tabs and keys
The screen SHALL show a tab bar with six tabs in this order: Overview, Map, Charts, Segments, Zones, Laps. The active tab SHALL be highlighted and also marked in a way that does not rely on colour. The screen SHALL support these keys:

| Key | Action |
|---|---|
| `1`–`6` | Switch to that tab |
| `Tab` / `Shift+Tab` | Next / previous tab, wrapping around |
| `j` / `↓`, `k` / `↑` | Move the selection in the active tab's table |
| `g` / `G` | Jump to the first / last row of the active tab's table, or on the Charts and Map tabs move the cursor to the start / end |
| `h` / `←`, `l` / `→` | On the Charts and Map tabs, move the cursor one chart column left / right |
| `H` / `L` | On the Charts tab, move the cursor ten columns left / right; on the Map tab, pan west / east |
| `J` / `K` | On the Map tab, pan south / north |
| `+` / `=`, `-` | On the Map tab, zoom in / out |
| `0` | On the Map tab, reset zoom and pan |
| `c` | On the Map tab, cycle the route colour |
| `x` | On the Charts tab, toggle the x axis between distance and time |
| `s` | On the Laps tab, toggle between laps and splits |
| `r` | Refetch this ride's detail and streams (in addition to starting a sync) |
| `o` | Open the ride's Strava page in the browser |
| `Esc` | Return to the feed |

A ride SHALL always open on the Overview tab, with the chart cursor at the start of the ride, the x axis set to distance, the route uncoloured and the map at 1×. The cursor is shared by the Charts and Map tabs. The cursor position, x axis, route colour, zoom and pan SHALL be kept when switching tabs within the same ride. The help overlay SHALL list these keys when it is opened on the ride detail screen. `Esc` SHALL return to the feed with the same selection, search, filters and scroll position as before the ride was opened.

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

## ADDED Requirements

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
