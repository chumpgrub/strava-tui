# ride-detail Specification

## Purpose

The ride detail screen shows a single cached ride the way the Strava web page does, as far as a terminal allows: a header, then tabs for overview stats, segments and PRs, heart-rate and power zones, and laps and splits. It works from the local cache and degrades cleanly when power, heart rate, GPS or detail data is missing.

## Requirements

### Requirement: Ride header
The ride detail screen SHALL show a header with the ride's name, local date and start time, sport type, bike name (or "no bike", or "unknown bike" when the gear ID isn't cached), the recording device name when Strava provides one, and an indoor/outdoor icon matching the feed's (🏠 or 🚴). The header SHALL render from the cached summary alone, before any detail has loaded.

#### Scenario: Header before detail loads
- **WHEN** the user opens a ride whose detail is not cached and the network is slow
- **THEN** the header shows the name, date, time, sport type and bike immediately, and the device name appears once the detail has loaded

#### Scenario: Ride without a bike
- **WHEN** a ride has no gear ID
- **THEN** the header shows "no bike"

### Requirement: Tabs and keys
The screen SHALL show a tab bar with six tabs in this order: Overview, Map, Charts, Segments, Zones, Laps. The active tab SHALL be highlighted and also marked in a way that does not rely on colour. The screen SHALL support these keys:

| Key | Action |
|---|---|
| `1`–`6` | Switch to that tab |
| `Tab` / `Shift+Tab` | Next / previous tab, wrapping around |
| `j` / `↓`, `k` / `↑` | Move the selection in the active tab's table |
| `g` / `G` | Jump to the first / last row of the active tab's table |
| `s` | On the Laps tab, toggle between laps and splits |
| `r` | Refetch this ride's detail and streams (in addition to starting a sync) |
| `o` | Open the ride's Strava page in the browser |
| `Esc` | Return to the feed |

A ride SHALL always open on the Overview tab. The help overlay SHALL list these keys when it is opened on the ride detail screen. `Esc` SHALL return to the feed with the same selection, search, filters and scroll position as before the ride was opened.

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
The Overview tab SHALL show a stats grid with: distance, moving time, elapsed time, elevation gain, average and max speed, average and max heart rate, calories, and relative effort. For indoor rides (sport type `VirtualRide` or the trainer flag set), it SHALL also show average power, normalized power, max power, intensity factor and TSS, as defined in `ride-metrics`, with TSS labelled as an estimate. Outdoor rides SHALL NOT show power stats, even when Strava provides estimated power. Any stat that is unavailable SHALL render as a muted `—`, never as `0`, `NaN` or `undefined`. Units and number formats SHALL match the feed's, except that distance SHALL show two decimal places, as Strava shows a ride's distance (for example `4.64 mi`). Below the grid, the tab SHALL show the ride's description, wrapped to the screen width, or nothing when it has none.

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

### Requirement: Map and Charts placeholders
The Map and Charts tabs SHALL show a muted note that they are not available yet. The note SHALL NOT be an error.

#### Scenario: Map tab
- **WHEN** the user presses `2`
- **THEN** the Map tab is active and shows a muted "not available yet" note

### Requirement: Segments tab
The Segments tab SHALL list the ride's segment efforts in the order they occurred, with these columns: badge, segment name, distance, average grade, elapsed time, average heart rate, and average power (indoor rides only; blank for outdoor rides). The badge SHALL show `PR` for a personal-record rank of 1, `2nd` or `3rd` for ranks 2 and 3, and 🏆 with the rank for a KOM/QOM rank from 1 to 10; when an effort has both, both SHALL show. The table SHALL fit the terminal width by truncating the segment name with `…` and dropping average power, then average HR, then average grade, when needed. It SHALL scroll to keep the selected row visible. Above the table, the tab SHALL show the number of efforts and the number of PRs. When the ride has no segment efforts, the tab SHALL say so.

#### Scenario: PR badges
- **WHEN** a ride has efforts with PR ranks 1, 3 and none
- **THEN** their badges are `PR`, `3rd` and blank, and the summary counts 1 PR

#### Scenario: KOM rank
- **WHEN** an effort has a KOM rank of 4 and a PR rank of 1
- **THEN** its badge shows both `PR` and 🏆 4

#### Scenario: Indoor ride without segments
- **WHEN** a `VirtualRide` has no segment efforts
- **THEN** the Segments tab says the ride has no segments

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
