## MODIFIED Requirements

### Requirement: Feed columns
Each row SHALL show the following columns:
- date (local start date)
- type: the ride's type label, as defined by the type filter (see "Filter panel"): `indoor` when the sport type is `VirtualRide` or the trainer flag is set, otherwise `road`, `gravel`, `mtb`, `e-bike`, `e-mtb` or `velomobile` for its sport type
- name
- distance
- moving time
- elevation gain
- average speed
- average heart rate
- average power
- PR count
- relative effort

Average power SHALL be shown only for indoor rides; outdoor rides leave that cell blank. A ride whose sport type has no type label SHALL show a muted `—` in the type column. Any other value that is missing SHALL render as a muted `—`, never as `0`, `NaN` or `undefined`. A PR count of zero SHALL render blank.

#### Scenario: Outdoor ride without power
- **WHEN** an outdoor ride has average HR 142 and an estimated average power from Strava
- **THEN** the row shows the HR and leaves the power cell blank

#### Scenario: Indoor ride with power
- **WHEN** a `VirtualRide` has average power 212 W
- **THEN** the row shows type `indoor` and 212 W

#### Scenario: Ride without heart rate
- **WHEN** a ride has no average heart rate
- **THEN** the HR cell shows a muted `—`

#### Scenario: Trainer ride shows indoor
- **WHEN** a ride of sport type `Ride` has the trainer flag set
- **THEN** its type cell shows `indoor`, not `road`

#### Scenario: Outdoor ride type
- **WHEN** an outdoor ride has sport type `MountainBikeRide`
- **THEN** its type cell shows `mtb`

#### Scenario: Unknown sport type
- **WHEN** a cached ride has a sport type with no type label
- **THEN** its type cell shows a muted `—`

### Requirement: Responsive column layout
The table SHALL fit the terminal width without wrapping. When the full set of columns does not fit, it SHALL drop columns in this order until the rest fit: type, relative effort, PR count, average power, elevation, average speed, average HR, moving time. Date, name and distance SHALL always be shown. The name SHALL take the remaining width and be truncated with `…`. The table SHALL re-lay itself out when the terminal is resized.

#### Scenario: Narrow terminal
- **WHEN** the terminal is 60 columns wide
- **THEN** no row wraps, date, name and distance are visible, and long names end in `…`

#### Scenario: Resize
- **WHEN** the terminal is widened from 80 to 160 columns
- **THEN** previously hidden columns appear without restarting

#### Scenario: Type dropped first
- **WHEN** the terminal is just too narrow for every column
- **THEN** the type column is hidden and relative effort is still shown

### Requirement: Column sorting
The feed SHALL let the user sort the table by any titled column: date, type, name, distance, moving time, elevation gain, average speed, average heart rate, average power, PR count and relative effort.

**Header cursor.** The table header SHALL always mark one column title as the cursor column, with an underline, so the user can see which column `s` will act on. `←` and `→` SHALL move the cursor to the previous or next visible titled column, stopping at the first and last without wrapping around. When the feed is first shown in a session, the cursor SHALL be on the date column. Moving the cursor SHALL NOT change the order of the rows.

**Sorting.** Pressing `s` SHALL sort the feed by the cursor's column. When that column is not the current sort column, the first direction SHALL be descending (newest, largest or most first) for every column except the name, which SHALL sort A→Z, and the type, which SHALL sort ascending. Pressing `s` on the current sort column SHALL reverse the direction. The default sort SHALL be date, descending.

**Ordering rules.**
- Name ordering SHALL ignore case.
- Type ordering SHALL follow the type filter's order, not the alphabet: ascending is indoor, road, gravel, mtb, e-bike, e-mtb, velomobile. A ride with no type label SHALL be treated as missing.
- A missing value (one shown as a muted `—`) SHALL sort after every present value, in both directions.
- Average power on outdoor rides, shown blank, SHALL be treated as missing.
- A PR count of zero, shown blank, SHALL sort as the value 0, not as missing.
- Rides with equal values SHALL be ordered by start time, newest first, in both directions.

**Indicator.** The sorted column's title SHALL show `▼` when descending, or `▲` when ascending (for the name, `▲` means A→Z; for the type, `▲` means indoor first). Every titled column SHALL have room for its title and the arrow without truncation. When the sort is not the default, and the sorted column has been dropped because the terminal is too narrow, the line above the table SHALL show the sort, for example `sort: RE ▼`, together with any search and filter summary.

**Selection.** After the sort changes, the ride that was selected SHALL stay selected, and the list SHALL scroll so it is visible.

**Scope.** The sort SHALL apply to the rides that match the current search and filters. It SHALL NOT affect the weekly distance sparkline. The sort and the cursor SHALL last for the session and SHALL NOT be persisted. `Esc` in the feed SHALL NOT reset the sort.

#### Scenario: Sort by elevation
- **WHEN** the cursor is on Elev and the feed is sorted by date, and the user presses `s`
- **THEN** the ride with the most climbing is listed first, and the Elev title shows `▼`

#### Scenario: Flip direction
- **WHEN** the feed is sorted by Elev descending and the user presses `s` with the cursor on Elev
- **THEN** the ride with the least climbing is listed first, and the Elev title shows `▲`

#### Scenario: Name sorts A to Z first
- **WHEN** the user moves the cursor to Name and presses `s`
- **THEN** "alpine climb" is listed before "Big Loop", which is listed before "coffee spin"

#### Scenario: Moving the cursor does not re-sort
- **WHEN** the feed is sorted by HR and the user presses `←` twice
- **THEN** the cursor moves two columns left and the rows stay in HR order

#### Scenario: Cursor moves left from Name
- **WHEN** the cursor is on Name and the user presses `←`
- **THEN** the cursor moves to Type, and pressing `←` again moves it to Date

#### Scenario: Sort by type
- **WHEN** the cache has road, mtb, gravel and virtual rides, and the user moves the cursor to Type and presses `s`
- **THEN** the virtual rides are listed first, then road, then gravel, then mtb, each group newest first, and the Type title shows `▲`

#### Scenario: Reverse type order
- **WHEN** the feed is sorted by Type ascending and the user presses `s` with the cursor on Type
- **THEN** the mtb rides are listed first and the virtual rides last, and the Type title shows `▼`

#### Scenario: Unknown type sorts last
- **WHEN** a ride has a sport type with no type label and the feed is sorted by Type, first ascending and then descending
- **THEN** in both directions that ride is at the bottom of the list

#### Scenario: Cursor stops at the edge
- **WHEN** the cursor is on Date and the user presses `←`
- **THEN** the cursor stays on Date

#### Scenario: Missing heart rate sorts last
- **WHEN** some rides have no average heart rate and the feed is sorted by HR, first descending and then ascending
- **THEN** in both directions the rides without heart rate are at the bottom of the list

#### Scenario: Outdoor rides last by power
- **WHEN** the feed is sorted by power, descending
- **THEN** indoor rides are listed from highest to lowest average power, followed by every outdoor ride

#### Scenario: Zero PRs are not missing
- **WHEN** the feed is sorted by PRs, ascending, and some rides have 0 PRs and some have no PR count
- **THEN** the rides with 0 PRs are listed first, and the rides with no PR count are listed last

#### Scenario: Ties ordered by date
- **WHEN** three rides each have a relative effort of 42 and the feed is sorted by RE
- **THEN** those three rides are listed together, newest first

#### Scenario: Selection kept across a sort
- **WHEN** the 3rd ride by date is selected and it is the longest ride, and the user sorts by distance
- **THEN** that ride is still selected and is now the first row

#### Scenario: Selected ride scrolled into view
- **WHEN** the selected ride moves to row 300 after a sort, on a screen showing 20 rows
- **THEN** the list scrolls so row 300 is visible and selected

#### Scenario: Sorted column hidden on a narrow terminal
- **WHEN** the feed is sorted by RE descending and the terminal narrows until RE is dropped
- **THEN** the rows stay in RE order, the line above the table shows `sort: RE ▼`, and the cursor is on a visible column

#### Scenario: Sort combined with search
- **WHEN** the search is `gran` and the feed is sorted by distance, descending
- **THEN** only rides matching `gran` are listed, longest first

#### Scenario: Esc keeps the sort
- **WHEN** a search is applied, the feed is sorted by HR, and the user presses `Esc`
- **THEN** the search is cleared, every ride is listed, and the rows stay in HR order

#### Scenario: Restoring the default order
- **WHEN** the feed is sorted by HR and the user moves the cursor to Date and presses `s`
- **THEN** the feed is listed newest first again

### Requirement: Filter panel
Pressing `f` SHALL open a filter panel with these filters:
- **date range:** all time, last 30 days, last 90 days, this year, or a custom from/to date entered as `YYYY-MM-DD`
- **type:** one ride type, as described below
- **bike:** any, or one of the athlete's bikes by name, including retired bikes and rides with no bike
- **minimum distance:** in the configured distance unit

The type filter SHALL offer these choices, in this order:

| Choice | Matches |
|---|---|
| all | every ride |
| indoor | sport type `VirtualRide`, or the trainer flag set |
| outdoor | every ride that is not indoor |
| road | outdoor rides of sport type `Ride` |
| gravel | outdoor rides of sport type `GravelRide` |
| mtb | outdoor rides of sport type `MountainBikeRide` |
| e-bike | outdoor rides of sport type `EBikeRide` |
| e-mtb | outdoor rides of sport type `EMountainBikeRide` |
| velomobile | outdoor rides of sport type `Velomobile` |

An indoor ride SHALL NOT match any of the outdoor types, whatever its sport type. All, indoor and outdoor SHALL always be offered. An outdoor type SHALL be offered only when at least one cached outdoor ride has it, except that the type currently applied SHALL always be offered. Only one type SHALL be chosen at a time.

Applying the panel SHALL filter the feed, and the active filters SHALL be summarised above the table. The type SHALL appear in the summary by its label (for example `mtb`) when it is not all. Filters and search SHALL combine (both must match). Filters SHALL last for the session and SHALL NOT be persisted. An invalid custom date SHALL be reported inline, and the panel SHALL stay open.

#### Scenario: Indoor only
- **WHEN** the user sets type to indoor and applies
- **THEN** only rides whose type column shows `indoor` are listed, and the summary shows "indoor"

#### Scenario: Mountain bike only
- **WHEN** the cache has road, mtb and virtual rides, and the user sets type to mtb and applies
- **THEN** only outdoor `MountainBikeRide` rides are listed, and the summary shows "mtb"

#### Scenario: Trainer ride is not road
- **WHEN** a ride of sport type `Ride` has the trainer flag set, and the type is road
- **THEN** that ride is not listed; it is listed when the type is indoor

#### Scenario: Only present types offered
- **WHEN** the cache has `Ride`, `VirtualRide` and `MountainBikeRide` rides only
- **THEN** the type choices are all, indoor, outdoor, road and mtb, in that order

#### Scenario: Applied type stays offered
- **WHEN** the type gravel is applied, and a sync removes the last gravel ride
- **THEN** the feed says no rides match, and the panel still offers gravel as the current choice

#### Scenario: Combined with search
- **WHEN** the type is outdoor, minimum distance is 50 km and the search is `gran`
- **THEN** only outdoor rides of at least 50 km whose names fuzzily match `gran` are listed

#### Scenario: Invalid date
- **WHEN** the user enters `2026-13-01` as the from date
- **THEN** the panel shows an error next to that field and does not close

#### Scenario: Nothing matches
- **WHEN** the active filters match no rides
- **THEN** the feed says no rides match and how to clear the filters
