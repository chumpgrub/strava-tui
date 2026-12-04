## MODIFIED Requirements

### Requirement: Tabs and keys
The screen SHALL show a tab bar with six tabs in this order: Overview, Map, Charts, Segments, Zones, Laps. The active tab SHALL be highlighted and also marked in a way that does not rely on colour. The tab bar SHALL be separated from the tab's content below it by one blank line. When the terminal is at least 30 rows tall, the tab bar SHALL also be separated from the header above it by one blank line, so it reads as navigation rather than as part of the header; in a shorter terminal that row SHALL go to the tab instead. The screen SHALL support these keys:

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

#### Scenario: Tab bar set apart
- **WHEN** the user opens a ride in a terminal 30 or more rows tall
- **THEN** there is one blank line between the header's date line and the tab bar, and one blank line between the tab bar and the Overview's first frame

#### Scenario: No extra spacing in a short terminal
- **WHEN** the user opens a ride in an 80×24 terminal
- **THEN** the tab bar is directly under the header's date line, with one blank line between it and the Overview's first frame
