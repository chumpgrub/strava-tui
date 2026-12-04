## MODIFIED Requirements

### Requirement: Overview tab
The Overview tab SHALL show the ride's stats as a set of framed regions, each a dimmed rounded border with its title set into the top edge, as on the feed. Every stat the tab shows SHALL use the units and number formats of the feed, except that distance SHALL show two decimal places, as Strava shows a ride's distance (for example `4.64 mi`). Any stat that is unavailable SHALL render as a muted `—`, never as `0`, `NaN` or `undefined`, and as a muted `…` while the data it needs is still loading.

**Ride tiles.** A frame titled `Ride` SHALL show the headline stats as tiles, each a bold value above a muted label: distance, moving time, elevation gain, average speed and relative effort. For indoor rides (sport type `VirtualRide` or the trainer flag set), the tiles SHALL be distance, moving time, elevation gain, normalized power, intensity factor and TSS, as defined in `ride-metrics`, with TSS labelled as an estimate.

**Details.** Below the tiles, a frame titled `Details` SHALL show every other stat as label/value pairs in as many columns as fit: elapsed time, stopped time (elapsed time minus moving time), max speed, average and max heart rate, and calories; for indoor rides also average speed, relative effort, average power and max power. Outdoor rides SHALL NOT show power stats anywhere on the tab, even when Strava provides estimated power. When the ride is indoor and no FTP is known, a muted note in the frame SHALL say to set FTP on Strava or with the `ftp` config key. When the ride has a heart-rate stream and heart-rate zones are known, the frame SHALL end with a zone strip: one bar across the frame's width split into segments proportional to the time in each heart-rate zone (as defined in `ride-metrics`), each in its zone's colour, and below it each zone's number and share as a percentage, for example `Z1 8%  Z2 31%  Z3 38%  Z4 19%  Z5 4%`. The strip SHALL be omitted, without a note, when there is no heart-rate stream, no zones, or the streams are still loading. When the tab has room (see **Height**), one blank line SHALL separate the zone strip from the stats, or the FTP note, above it.

**Route.** When the screen is at least 100 columns wide and the ride has a route (as defined in `route-map`), a frame titled `Route` SHALL sit to the right of the tiles and Details, one column apart from them, a third of the screen wide and at most 42 columns including its border, and exactly as tall as the tiles and Details together. It SHALL show the route fitted to the frame, uncoloured, with start and finish markers and no cursor. It SHALL be omitted, without a note, when the screen is narrower, when the ride has no route, or when the frame would have fewer than 4 rows inside; the tiles and Details then use the full width. Once the `latlng` stream arrives, the route SHALL be redrawn from it.

**Elevation.** Below, a full-width frame SHALL show the elevation profile: an area chart of altitude against distance, 5 rows high, or taller when the tab has room (see **Height**), with the maximum and minimum elevation labelled in the configured units. The frame SHALL be titled `Elevation` followed by the elevation gain and the altitude range, for example `Elevation · ↑ 1,204 m · 312–641 m`. The frame SHALL be omitted, without a note, when the ride has no altitude or distance stream or its streams are still loading.

**Highlights.** Below, a full-width frame SHALL list the ride's segment efforts that earned a badge (a PR rank from 1 to 3, or a KOM/QOM rank from 1 to 10), in ride order, one per row with the same badge as the Segments tab, the segment name (truncated with `…` when needed) and the elapsed time. The frame SHALL be titled `Highlights` followed by the number of PRs (efforts with a PR rank of 1, counted as on the Segments tab) and, when there are any, the number of top-ten KOM/QOM placings, for example `Highlights · 1 PR · 1 top 10`. When not all efforts fit, the last row SHALL say how many more there are on the Segments tab. The frame SHALL be omitted, without a note, when the ride's detail is not cached or no effort earned a badge.

**Notes.** Below, a full-width frame titled `Notes` SHALL show the ride's description, wrapped to the frame's width and cut off with `…` when it doesn't fit. It SHALL be omitted when the ride has no description.

**Height.** The blank line above the zone strip SHALL be shown only when, with it, the elevation profile (at 5 rows), Highlights and Notes are all shown in full; it makes Details, and the Route frame beside it, one row taller. When the elevation profile, Highlights and Notes are all shown in full and the tab still has rows to spare, the elevation profile SHALL grow by those rows, up to 12 rows high; any rows beyond that stay blank below the tab's content. Highlights and Notes SHALL keep their size and sit below the taller profile. No other region grows, so a tab without an elevation profile may leave rows blank. The regions SHALL fit the height the tab is given, by these steps in order as the height shrinks: the elevation profile gives back its extra rows down to 5, then the blank line above the zone strip goes, then Notes loses rows and then goes, then Highlights loses rows and then goes, then the elevation profile shrinks to 3 rows and then goes. When the tiles and Details don't fit framed even then, every frame on the tab SHALL be drawn bare (no border or title, same content), and the tiles' labels SHALL stay. A frame SHALL never be drawn cut off.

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

#### Scenario: Taller profile with room to spare
- **WHEN** an outdoor ride with a route, an elevation profile, 3 highlights and 4 lines of notes is opened, and the tab is 3 rows taller than those regions need with a 5-row profile
- **THEN** the elevation profile is 8 rows high, and the Highlights and Notes frames below it show all 3 efforts and all 4 lines

#### Scenario: Profile capped at 12 rows
- **WHEN** a ride with an elevation profile and no highlights or notes is opened in a terminal tall enough to leave 20 rows spare below a 5-row profile
- **THEN** the elevation profile is 12 rows high, and the rows below it are blank

#### Scenario: Extra rows go before anything else
- **WHEN** the ride of the *Taller profile with room to spare* scenario is opened in a terminal 1 row shorter
- **THEN** the elevation profile is 7 rows high, and Highlights and Notes still show everything

#### Scenario: No growth while something is cut
- **WHEN** a ride's notes don't all fit the tab
- **THEN** the elevation profile is 5 rows high and the Notes frame takes the remaining rows, ending with `…`

#### Scenario: No profile, no growth
- **WHEN** an indoor trainer ride with no altitude stream is opened in a tall terminal
- **THEN** no region grows to fill the height, and the rows below the tab's content are blank

#### Scenario: Space above the zone strip
- **WHEN** an outdoor ride with a heart-rate stream and known zones is opened in a 120×40 terminal
- **THEN** Details shows its stats, one blank line, then the zone strip, and the Route frame is as tall as the Ride and Details frames together

#### Scenario: Space above the zone strip in a short terminal
- **WHEN** the same ride is opened in an 80×24 terminal
- **THEN** the zone strip sits directly under the stats, and the elevation profile is shown at 3 rows as before

#### Scenario: The blank line goes after the extra profile rows
- **WHEN** a ride with a zone strip, an elevation profile and notes is opened, and the tab is 1 row shorter than those regions need with the blank line and a 5-row profile
- **THEN** the blank line above the zone strip is left out, and the profile is 5 rows high with the notes shown in full
