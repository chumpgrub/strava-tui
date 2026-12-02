## MODIFIED Requirements

### Requirement: Overview tab
The Overview tab SHALL show the ride's stats as a set of framed regions, each a dimmed rounded border with its title set into the top edge, as on the feed. Every stat the tab shows SHALL use the units and number formats of the feed, except that distance SHALL show two decimal places, as Strava shows a ride's distance (for example `4.64 mi`). Any stat that is unavailable SHALL render as a muted `—`, never as `0`, `NaN` or `undefined`, and as a muted `…` while the data it needs is still loading.

**Ride tiles.** A frame titled `Ride` SHALL show the headline stats as tiles, each a bold value above a muted label: distance, moving time, elevation gain, average speed and relative effort. For indoor rides (sport type `VirtualRide` or the trainer flag set), the tiles SHALL be distance, moving time, elevation gain, normalized power, intensity factor and TSS, as defined in `ride-metrics`, with TSS labelled as an estimate.

**Details.** Below the tiles, a frame titled `Details` SHALL show every other stat as label/value pairs in as many columns as fit: elapsed time, stopped time (elapsed time minus moving time), max speed, average and max heart rate, and calories; for indoor rides also average speed, relative effort, average power and max power. Outdoor rides SHALL NOT show power stats anywhere on the tab, even when Strava provides estimated power. When the ride is indoor and no FTP is known, a muted note in the frame SHALL say to set FTP on Strava or with the `ftp` config key. When the ride has a heart-rate stream and heart-rate zones are known, the frame SHALL end with a zone strip: one bar across the frame's width split into segments proportional to the time in each heart-rate zone (as defined in `ride-metrics`), each in its zone's colour, and below it each zone's number and share as a percentage, for example `Z1 8%  Z2 31%  Z3 38%  Z4 19%  Z5 4%`. The strip SHALL be omitted, without a note, when there is no heart-rate stream, no zones, or the streams are still loading.

**Route.** When the screen is at least 100 columns wide and the ride has a route (as defined in `route-map`), a frame titled `Route` SHALL sit to the right of the tiles and Details, one column apart from them, a third of the screen wide and at most 42 columns including its border, and exactly as tall as the tiles and Details together. It SHALL show the route fitted to the frame, uncoloured, with start and finish markers and no cursor. It SHALL be omitted, without a note, when the screen is narrower, when the ride has no route, or when the frame would have fewer than 4 rows inside; the tiles and Details then use the full width. Once the `latlng` stream arrives, the route SHALL be redrawn from it.

**Elevation.** Below, a full-width frame SHALL show the elevation profile: an area chart of altitude against distance, 5 rows high, with the maximum and minimum elevation labelled in the configured units. The frame SHALL be titled `Elevation` followed by the elevation gain and the altitude range, for example `Elevation · ↑ 1,204 m · 312–641 m`. The frame SHALL be omitted, without a note, when the ride has no altitude or distance stream or its streams are still loading.

**Highlights.** Below, a full-width frame SHALL list the ride's segment efforts that earned a badge (a PR rank from 1 to 3, or a KOM/QOM rank from 1 to 10), in ride order, one per row with the same badge as the Segments tab, the segment name (truncated with `…` when needed) and the elapsed time. The frame SHALL be titled `Highlights` followed by the number of PRs (efforts with a PR rank of 1, counted as on the Segments tab) and, when there are any, the number of top-ten KOM/QOM placings, for example `Highlights · 1 PR · 1 top 10`. When not all efforts fit, the last row SHALL say how many more there are on the Segments tab. The frame SHALL be omitted, without a note, when the ride's detail is not cached or no effort earned a badge.

**Notes.** Below, a full-width frame titled `Notes` SHALL show the ride's description, wrapped to the frame's width and cut off with `…` when it doesn't fit. It SHALL be omitted when the ride has no description.

**Height.** The regions SHALL fit the height the tab is given, by these steps in order as the height shrinks: Notes loses rows and then goes, then Highlights loses rows and then goes, then the elevation profile shrinks to 3 rows and then goes. When the tiles and Details don't fit framed even then, every frame on the tab SHALL be drawn bare (no border or title, same content), and the tiles' labels SHALL stay. A frame SHALL never be drawn cut off.

#### Scenario: Outdoor ride
- **WHEN** an outdoor ride with heart rate and Strava-estimated power is opened
- **THEN** the Ride frame shows distance, moving time, elevation, average speed and relative effort tiles, Details shows heart rate, and no power, NP, IF or TSS appears anywhere on the tab

#### Scenario: Indoor ride with FTP
- **WHEN** a `VirtualRide` with a watts stream is opened and the effective FTP is 250 W
- **THEN** the Ride frame shows NP, IF and TSS tiles with TSS marked as an estimate, and Details shows average power, max power, average speed and relative effort

#### Scenario: Indoor ride without FTP
- **WHEN** an indoor ride with a watts stream is opened and no FTP is known
- **THEN** the NP tile is shown, the IF and TSS tiles show `—`, and a muted note in Details says to set FTP on Strava or with the `ftp` config key

#### Scenario: Missing heart rate
- **WHEN** a ride has no heart-rate data
- **THEN** average and max HR in Details show a muted `—` and there is no zone strip

#### Scenario: Stopped time
- **WHEN** a ride has an elapsed time of 2:58:30 and a moving time of 2:41:07
- **THEN** Details shows a stopped time of `17:23`

#### Scenario: Zone strip
- **WHEN** an outdoor ride with a heart-rate stream is opened, heart-rate zones are known, and 31% of its time was in zone 2
- **THEN** Details ends with a bar split by zone and a line including `Z2 31%`

#### Scenario: Elevation profile
- **WHEN** an outdoor ride with 1,204 m of gain and altitude ranging from 312 m to 641 m is opened with metric units
- **THEN** a frame titled `Elevation · ↑ 1,204 m · 312–641 m` shows the profile, labelled `641 m` at the top and `312 m` at the bottom

#### Scenario: Trainer ride without altitude
- **WHEN** an indoor trainer ride with no altitude stream is opened
- **THEN** the Overview shows no Elevation frame and no note about it

#### Scenario: Route map beside the grid
- **WHEN** an outdoor ride with a summary polyline is opened in a 120-column terminal
- **THEN** a 40-column-wide Route frame with start and finish markers appears to the right of the Ride and Details frames, as tall as both together, before the streams have loaded

#### Scenario: Narrow terminal
- **WHEN** an outdoor ride with a route is opened in an 80-column terminal
- **THEN** the Overview shows no Route frame and no note about it, and the Ride and Details frames use the full width

#### Scenario: Highlights
- **WHEN** a ride's efforts include a PR, a 3rd-best time and a KOM rank of 4 on another segment
- **THEN** a frame titled `Highlights · 1 PR · 1 top 10` lists those three efforts with their badges and times

#### Scenario: No highlights
- **WHEN** no effort on the ride earned a badge
- **THEN** the Overview shows no Highlights frame and no note about it

#### Scenario: Short terminal
- **WHEN** a ride with a description and highlights is opened in a terminal too short to show everything
- **THEN** the Notes frame goes first, then Highlights, then the elevation profile shrinks, and the Ride and Details frames are always shown

#### Scenario: Very short terminal
- **WHEN** the tab is given fewer rows than the framed Ride and Details frames need
- **THEN** the tiles and Details stats are shown without borders, and no frame is shown cut off

### Requirement: Map tab
The Map tab SHALL show the ride's route, as defined in `route-map`, in a frame the full width of the screen and the height left on the tab. The frame SHALL be titled `Map` followed by the zoom level (for example `Map · 4×`) and, when the route is coloured, the colour metric's name (for example `Map · 4× · Heart rate`). Inside the frame, the route SHALL use the full inner width and the height left after one readout line above it and one legend line below it. The readout line SHALL be the same as the Charts tab's readout at the cursor. The legend line SHALL show the start and finish markers and what they mean, and the colour metric: either `colour: none` with a hint that `c` changes it, or the metric's name with its low value, the 6 gradient steps and its high value in the configured units. The map SHALL be redrawn when the terminal is resized, keeping its zoom and centre.

#### Scenario: Outdoor ride
- **WHEN** an outdoor ride with a `latlng` stream is opened on the Map tab
- **THEN** the route fills the framed map area with `▶` at the start and `■` at the finish, the frame is titled `Map · 1×`, and the legend shows `colour: none`

#### Scenario: Resize
- **WHEN** the Map tab is at 4× and the terminal is resized
- **THEN** the map is redrawn at the new size, still at 4× with the same centre

### Requirement: Map zoom and pan
On the Map tab, `+` and `=` SHALL zoom in, `-` SHALL zoom out, `H`, `J`, `K` and `L` SHALL pan west, south, north and east, and `0` SHALL reset the view, as defined in `route-map`. Zoom keys at a limit and pan keys at the route's edge SHALL do nothing.

#### Scenario: Zoom in on a climb
- **WHEN** the user presses `+` twice on the Map tab
- **THEN** the map is at 4× around the same centre and the frame title shows `4×`

#### Scenario: Reset
- **WHEN** the map is at 8× and panned, and the user presses `0`
- **THEN** the map shows the whole route at 1×

### Requirement: Charts tab
The Charts tab SHALL show stacked charts of the ride's streams against a shared x axis, in this order: elevation (area chart), speed, heart rate, power, and cadence (line charts). Each chart SHALL appear only when its stream exists and has usable values. Power SHALL be charted only for indoor rides. Each chart SHALL be labelled with its name and show its maximum and minimum in the configured units (`m`/`ft`, `km/h`/`mph`, `bpm`, `W`, `rpm`). The x axis SHALL be distance by default, in km or mi, with tick labels under the last chart. With `x`, it SHALL switch to elapsed time, in `h:mm`. On the time axis, pauses longer than 30 seconds SHALL be shown as gaps rather than joined lines. When the ride has no distance stream, the x axis SHALL be time, and `x` SHALL show a muted note that distance isn't available.

When every chart that is shown fits at least 3 rows high inside its own frame, each chart SHALL be drawn in a frame titled with its name, with the readout line above the frames and the x-axis row below the last one, aligned with the plots. Otherwise the charts SHALL be drawn without frames, each with its name on a line above it. Either way, the plots SHALL be two columns narrower than the screen, so the cursor moves by the same step in both layouts.

The charts SHALL share the available height equally, each at least 3 rows high plus its label or frame. When not all of them fit even without frames, the lowest charts in the order above SHALL be left out, and a muted note SHALL say how many charts are hidden and that a taller terminal shows them. The charts SHALL resize when the terminal is resized.

#### Scenario: Outdoor ride with HR
- **WHEN** an outdoor ride with altitude, distance, speed, heart-rate and cadence streams and a Strava-estimated watts stream is opened on the Charts tab
- **THEN** elevation, speed, heart rate and cadence charts are shown against distance, and no power chart

#### Scenario: Indoor ride with power
- **WHEN** a `VirtualRide` with heart-rate, watts and cadence streams and no altitude stream is opened on the Charts tab
- **THEN** speed, heart rate, power and cadence charts are shown, and no elevation chart

#### Scenario: Framed charts
- **WHEN** four charts are available and the terminal is tall enough for each to have 3 rows inside a frame
- **THEN** each chart is drawn in a frame titled with its name, for example `Heart rate`

#### Scenario: Unframed charts
- **WHEN** four charts are available and the terminal is too short to frame them all but tall enough to show them unframed
- **THEN** all four charts are shown without frames, each with its name above it

#### Scenario: Toggle to time
- **WHEN** the Charts tab shows a 2-hour ride against distance and the user presses `x`
- **THEN** the charts are redrawn against elapsed time with tick labels such as `0:30` and `1:00`

#### Scenario: Café stop on the time axis
- **WHEN** a ride has a 20-minute pause and the x axis is time
- **THEN** every chart is blank over those 20 minutes

#### Scenario: Short terminal
- **WHEN** five charts are available and the terminal leaves room for only three
- **THEN** elevation, speed and heart rate are shown, and a muted note says two charts are hidden

### Requirement: Segments tab
The Segments tab SHALL list the ride's segment efforts in the order they occurred, in a frame titled `Segments` followed by the number of efforts and the number of PRs (for example `Segments · 14 · 3 PRs`), with these columns: badge, segment name, distance, average grade, elapsed time, average heart rate, and average power (indoor rides only; blank for outdoor rides). The badge SHALL show `PR` for a personal-record rank of 1, `2nd` or `3rd` for ranks 2 and 3, and 🏆 with the rank for a KOM/QOM rank from 1 to 10; when an effort has both, both SHALL show. The table SHALL fit inside the frame by truncating the segment name with `…` and dropping average power, then average HR, then average grade, when needed. It SHALL scroll to keep the selected row visible. When the ride has no segment efforts, the tab SHALL say so. `Enter` SHALL open the selected segment's history in place of the framed table, as described in `segment-history`; closing it SHALL show the table again with the same selection and scroll position.

#### Scenario: PR badges
- **WHEN** a ride has efforts with PR ranks 1, 3 and none
- **THEN** their badges are `PR`, `3rd` and blank, and the frame title counts 1 PR

#### Scenario: Frame title
- **WHEN** a ride has 14 segment efforts, 3 of them PRs
- **THEN** the table's frame is titled `Segments · 14 · 3 PRs`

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
The Zones tab SHALL show time in heart-rate zones for any ride with a heart-rate stream, and time in power zones for indoor rides with a watts stream, as defined in `ride-metrics`, each section in a frame titled `Heart-rate zones (bpm)` or `Power zones (W)`. When both frames are shown and the screen is at least 100 columns wide, they SHALL sit side by side, one column apart and equally wide; otherwise the power frame SHALL be below the heart-rate frame. When the frames don't fit the height the tab is given, the sections SHALL be drawn without frames instead, each with its title on a line above it and one blank line between them, so nothing is cut off. Each zone SHALL be one row with the zone number, its range, a horizontal bar scaled to the largest zone, the time spent, and the share of the total as a percentage. When a section cannot be computed, its frame SHALL contain a muted note saying why: no heart-rate data, no heart-rate zones set on Strava, no power data, or no FTP. Outdoor rides SHALL show no power frame.

#### Scenario: Indoor ride with HR and power
- **WHEN** an indoor ride with heart-rate and watts streams is opened in a 120-column terminal, and zones and FTP are known
- **THEN** the Zones tab shows the heart-rate zone frame and the power zone frame side by side

#### Scenario: Narrow terminal
- **WHEN** the same ride is opened in an 80-column terminal
- **THEN** the power zone frame is below the heart-rate zone frame

#### Scenario: Short terminal
- **WHEN** an indoor ride with 5 heart-rate zones and 7 power zones is opened in an 80×24 terminal
- **THEN** the two sections are shown without frames, each under its title, and the header is not pushed off the screen

#### Scenario: Ride without a heart-rate monitor
- **WHEN** an outdoor ride has no heart-rate stream
- **THEN** the Zones tab shows only the heart-rate frame, containing a muted note saying there is no heart-rate data

#### Scenario: Zone row
- **WHEN** 18 minutes of a 60-minute ride were in HR zone 2 (120–145 bpm)
- **THEN** zone 2's row shows `120–145`, a bar, `18:00` and `30%`

### Requirement: Laps tab
The Laps tab SHALL show either the lap table or the splits table, starting with laps, and `s` SHALL toggle between them. The table SHALL be in a frame titled with the current view's name, its number of rows, and a hint that `s` switches to the other view, for example `Laps · 6 · s splits` or `Splits (km) · 62 · s laps`. The lap table SHALL have one row per lap with: lap number, distance, moving time, average speed, elevation gain, average heart rate, and average power (indoor rides only). The splits table SHALL have one row per split, as defined in `ride-metrics`, with: split number, distance, moving time, average speed, elevation change, and average heart rate. Missing values SHALL render as a muted `—`. When there are no splits (no distance or time stream), the splits view SHALL say so.

#### Scenario: Toggle to splits
- **WHEN** the Laps tab shows laps and the user presses `s`
- **THEN** the splits table is shown, in a frame titled starting with "Splits (km)" when units are metric

#### Scenario: Single lap
- **WHEN** a ride was recorded without pressing the lap button
- **THEN** the lap table shows one lap covering the whole ride, in a frame titled `Laps · 1 · s splits`

#### Scenario: Trainer ride without distance
- **WHEN** an indoor trainer ride has no distance stream
- **THEN** the splits view says no splits are available
