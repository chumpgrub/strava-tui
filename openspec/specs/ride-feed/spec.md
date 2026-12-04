# ride-feed Specification

## Purpose

The ride feed is the home screen of strava-tui: a fast, keyboard-driven table of the athlete's cached rides, with search, filters and a weekly distance chart, from which every ride can be opened.

## Requirements

### Requirement: Feed reads from the local cache
The feed SHALL render from the local store alone, without waiting for the network. It SHALL list every cached ride, in the current sort order, which is newest first by start time unless the user has chosen another sort (see "Column sorting"). When a sync stores or removes rides, the feed SHALL update without user action. Each new ride SHALL be placed at its position in the current sort order, and the same ride SHALL stay selected if it still exists.

#### Scenario: Offline launch with cached rides
- **WHEN** 500 rides are cached and the network is unavailable
- **THEN** the feed shows those rides, newest first

#### Scenario: New ride arrives during viewing
- **WHEN** the feed is in the default order, the user has the third ride selected, and a sync stores a newer ride
- **THEN** the new ride appears at the top and the previously selected ride stays selected

#### Scenario: New ride arrives under another sort
- **WHEN** the feed is sorted by distance, descending, and a sync stores a ride that is the second-longest
- **THEN** the new ride appears in the second row, and the previously selected ride stays selected

#### Scenario: Empty cache while syncing
- **WHEN** no rides are cached and the first backfill is running
- **THEN** the feed shows a "syncing your rides" message with the number stored so far, and rows appear as pages are saved

#### Scenario: No rides at all
- **WHEN** the backfill has completed and the athlete has no rides
- **THEN** the feed shows a message saying no rides were found

### Requirement: Feed columns
When the side panel is not shown (see `feed-panel`), each row SHALL show the following columns; beside the panel, the table shows the slim set defined there:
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

#### Scenario: Slim columns beside the panel
- **WHEN** the side panel is shown
- **THEN** the rows show date, type, name, distance, moving time and elevation only

### Requirement: Units and formatting
Distance, elevation and speed SHALL follow the `units` setting: kilometres, metres and km/h for `metric`, and miles, feet and mph for `imperial`. Distance SHALL show one decimal place. Moving time SHALL be `H:MM:SS`, or `M:SS` under an hour. Dates SHALL show weekday, day and month (for example `Mon 24 Nov`) for the current year, and day, month and year (for example `24 Nov 2025`) for earlier years.

#### Scenario: Imperial units
- **WHEN** `units = "imperial"` and a ride is 40,234 m long with 610 m of climbing
- **THEN** the row shows `25.0 mi` and `2,001 ft`

#### Scenario: Short ride time
- **WHEN** a ride's moving time is 1,805 seconds
- **THEN** the moving time shows `30:05`

### Requirement: Responsive column layout
The table SHALL fit the terminal width without wrapping. When the band is shown, the table SHALL be drawn inside a dimmed, rounded border titled `Rides · <n>`, where `n` is the number of rides listed, and the summary line and the search box SHALL sit inside that border, above the column headers. The table's columns and the selected row's highlight SHALL end inside the border. When the full set of columns does not fit, it SHALL drop columns in this order until the rest fit: type, relative effort, PR count, average power, elevation, average speed, average HR, moving time. Date, name and distance SHALL always be shown. The name SHALL take the remaining width and be truncated with `…`. The table SHALL re-lay itself out when the terminal is resized.

#### Scenario: Narrow terminal
- **WHEN** the terminal is 60 columns wide
- **THEN** no row wraps, date, name and distance are visible, and long names end in `…`

#### Scenario: Resize
- **WHEN** the terminal is widened from 80 to 160 columns
- **THEN** previously hidden columns appear without restarting

#### Scenario: Type dropped first
- **WHEN** the terminal is just too narrow for every column
- **THEN** the type column is hidden and relative effort is still shown

#### Scenario: Table inside its border
- **WHEN** the band is shown and 1,204 rides are listed
- **THEN** the table's border is titled `Rides · 1,204`, and every row, including the selected row's highlight, ends before the border's right edge

#### Scenario: Summary inside the border
- **WHEN** the band is shown and the indoor filter is applied
- **THEN** the `filters: indoor` summary line appears inside the table's border, above the column headers
### Requirement: Keyboard navigation
The feed SHALL support these keys:

| Key | Action |
|---|---|
| `j` / `↓` | Move the selection down one row |
| `k` / `↑` | Move the selection up one row |
| `g` | Jump to the first row |
| `G` | Jump to the last row |
| `PgDn` / `PgUp` | Move one screen down or up |
| `←` / `→` | Move the header cursor to the previous or next column, as described in "Column sorting" |
| `s` | Sort by the cursor's column, or reverse the direction if it is already the sort column |
| `Enter` | Open the selected ride |
| `F` | Open the Fitness screen, as described in `fitness-screen` |

The selected row SHALL be highlighted across the full width of the table (every visible column and the gaps between them), and SHALL also be marked with `›`, so it stays identifiable in terminals without colour. The highlight SHALL be a subtle variation of the terminal's own background colour: slightly lighter on a dark background, slightly darker on a light one. Text on the selected row keeps its normal colours. When the terminal does not report its background, a neutral shade suited to a dark background SHALL be used, or one suited to a light background when the environment indicates one. The visible window SHALL scroll to keep the selection on screen, sized to the terminal height. The selection SHALL stop at the first and last rows, without wrapping around. `F`, `←`, `→` and `s` SHALL NOT act on the feed while the search box or the filter panel has focus.

#### Scenario: Scrolling past the window
- **WHEN** the screen shows 20 rows and the user presses `j` on the 20th
- **THEN** the list scrolls by one row and the 21st ride is selected

#### Scenario: Jump to bottom
- **WHEN** 1,200 rides are listed in the default order and the user presses `G`
- **THEN** the oldest ride is selected and visible

#### Scenario: Full-width highlight
- **WHEN** a ride is selected in a 120-column terminal
- **THEN** that row's highlight covers every visible column from the date to the last column, not just the name

#### Scenario: Highlight follows the terminal background
- **WHEN** the terminal reports a background of `#1e1e2e`
- **THEN** the selected row's background is a slightly lighter shade of it, not an unrelated colour such as blue

#### Scenario: Background not reported
- **WHEN** the terminal does not answer the background query within 200 ms
- **THEN** the feed still starts, using the fallback highlight shade

#### Scenario: Top boundary
- **WHEN** the first row is selected and the user presses `k`
- **THEN** the selection stays on the first row

#### Scenario: Open the Fitness screen
- **WHEN** the feed is shown and the user presses `F`
- **THEN** the Fitness screen opens

#### Scenario: F typed into search
- **WHEN** the search box is open and the user types `F`
- **THEN** `F` is added to the search text and the Fitness screen does not open

#### Scenario: s typed into search
- **WHEN** the search box is open and the user types `s`
- **THEN** `s` is added to the search text and the sort does not change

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

**Scope.** The sort SHALL apply to the rides that match the current search and filters. It SHALL NOT affect the weekly distance chart. The sort and the cursor SHALL last for the session and SHALL NOT be persisted. `Esc` in the feed SHALL NOT reset the sort.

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

### Requirement: Fuzzy search by name
Pressing `/` SHALL open a search input. As the user types, the feed SHALL show only rides whose name contains the typed characters in order (case-insensitive, gaps allowed), still in the current sort order. `Enter` SHALL close the input and keep the search applied. `Esc` SHALL close the input and clear the search. While the input is open, typed characters SHALL go to the input, not to other key bindings. A search that is applied SHALL be shown above the table, and pressing `Esc` in the feed SHALL clear it.

#### Scenario: Subsequence match
- **WHEN** the user types `mrnloop`
- **THEN** a ride named "Morning Loop" is listed and a ride named "Evening Ride" is not

#### Scenario: Typing q in search
- **WHEN** the search input is open and the user types `q`
- **THEN** `q` is added to the search text and the app does not quit

#### Scenario: Clear search
- **WHEN** a search is applied and the user presses `Esc` in the feed
- **THEN** all rides are listed again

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

The panel SHALL open with the date range field selected, and SHALL support these keys:

| Key | Action |
|---|---|
| `j` / `↓` / `Tab` | Select the next field, wrapping from the last field to the first |
| `k` / `↑` / `Shift+Tab` | Select the previous field, wrapping from the first field to the last |
| `l` / `→` | On the date range, type or bike field, the next choice, wrapping around; on a text field, move the text cursor right |
| `h` / `←` | On the date range, type or bike field, the previous choice, wrapping around; on a text field, move the text cursor left |
| `Backspace` | On a text field, delete the character before the text cursor |
| `Enter` | Apply the filters and close the panel |
| `Esc` | Close the panel without changing the filters |

The from and to fields are shown only while the date range is custom. The text fields SHALL accept only the characters their values can contain: digits and `-` for the from and to dates, and digits and `.` for the minimum distance. Any other character typed into them SHALL be ignored, so `h`, `j`, `k` and `l` are never typed into a text field; `j` and `k` move between fields from any field, and `h` and `l` do nothing on a text field. The panel SHALL show a hint line naming its keys, for example `↑/↓ j/k move · ←/→ h/l change · Enter apply · Esc cancel`.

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

#### Scenario: Vim keys choose a filter
- **WHEN** the cache has road and mtb rides, the user presses `f`, then `j`, `l`, `l`, `l`, `l` and `Enter`
- **THEN** the type is set to mtb (all → indoor → outdoor → road → mtb), and the summary shows "mtb"

#### Scenario: Vim keys and arrows are interchangeable
- **WHEN** the user opens the panel and presses `j`, `j`, `k`, then `↓`, `↑`
- **THEN** the type field is selected, the same as after `↓`, `↓`, `↑`, `↓`, `↑`

#### Scenario: Moving wraps around
- **WHEN** the panel is open with the date range field selected and the user presses `k`
- **THEN** the minimum distance field is selected

#### Scenario: h and l cycle choices backwards and forwards
- **WHEN** the date range field shows all time and the user presses `h`
- **THEN** it shows custom, and a further `l` shows all time again

#### Scenario: j and k leave a text field without typing
- **WHEN** the minimum distance field is selected and empty, and the user types `5`, `0`, then `k`
- **THEN** the minimum distance reads `50` and the bike field is selected

#### Scenario: Letters are ignored in text fields
- **WHEN** the from field is selected and the user types `2026-0h1l-01`
- **THEN** the from field reads `2026-01-01`

#### Scenario: Arrows still edit text
- **WHEN** the minimum distance field reads `50` with the text cursor at the end, and the user presses `←`, then types `.`
- **THEN** the field reads `5.0`

### Requirement: Weekly distance chart
When the side panel is not shown (see `feed-panel`), above the table the feed SHALL show total ride distance per week for the last 12 weeks, including the current one. Weeks start on Monday, in the ride's local time. The chart and its stats SHALL cover all cached rides, regardless of search, filters or sort.

The feed SHALL draw the chart in one of three forms, chosen by the terminal height so that the table always keeps at least 10 ride rows when a band is shown:

- **Full band:** a dimmed, rounded border titled `Weekly distance · 12 weeks`, holding the peak label row, a bar chart of 3 to 5 rows (taller terminals get more rows, up to 5), an axis row, and a stats line.
- **Compact band:** the same border and title, holding the peak label row, a 2-row bar chart and the stats line, without the axis row. Used when the full band would leave the table fewer than 10 ride rows.
- **Sparkline line:** no border. A single line with a one-row sparkline, this week's total and the 12-week average. Used when the compact band would leave the table fewer than 10 ride rows.

In the bar chart, each week is one bar, drawn with eighth-block characters, with one blank column between bars. Bars are as wide as the chart's width allows, up to 8 columns. The largest week fills the chart's height, and the other weeks scale relative to it. A week with no rides draws no bar. The bars start in line with the table's date column. On the row above the bars, the largest week's total (for example `74 mi`) SHALL be shown centred over that week's bar, kept within the chart's width. When several weeks tie for largest, the label goes over the most recent of them. When no week has any distance, the row is blank. The axis row SHALL label the first bar with its month, and every later bar whose week contains the first day of a month with that month (`Sep`, `Oct`), leaving out any label that would touch the one before it.

The stats line SHALL show this week's distance, number of rides (`1 ride`, `3 rides`) and moving time (left out when there are no rides this week), how this week compares to the 12-week average as a rounded percentage (`▲ 12% vs avg`, `▼ 41% vs avg`, `±0% vs avg`, left out when the average is zero), and the 12-week average per week (`avg 142.0 km/wk`). Distances follow the `units` setting.

#### Scenario: Gap week
- **WHEN** the athlete did not ride in week 5 of the last 12
- **THEN** the fifth bar is empty, and the others scale relative to the largest week

#### Scenario: Unaffected by filters
- **WHEN** the indoor filter is applied
- **THEN** the chart and its stats still reflect all rides

#### Scenario: Full band on a tall terminal
- **WHEN** the terminal is 40 rows high
- **THEN** the feed shows a bordered band titled `Weekly distance · 12 weeks` with the peak label, a 5-row bar chart, an axis row of month labels and the stats line

#### Scenario: Peak label over the tallest bar
- **WHEN** units are imperial and the largest of the 12 weeks is the ninth, at 74 miles
- **THEN** `74 mi` appears on the row above the bars, centred over the ninth bar, and nowhere to the left of the chart

#### Scenario: Compact band
- **WHEN** the terminal is 24 rows high
- **THEN** the band shows a 2-row bar chart and the stats line, with no axis row, and the table shows at least 10 ride rows

#### Scenario: Sparkline line on a short terminal
- **WHEN** the terminal is 20 rows high
- **THEN** the feed shows the single sparkline line with this week's total and the average, and neither the band nor the table has a border

#### Scenario: Stats line
- **WHEN** this week has 2 rides totalling 84.2 km in 4:12:30 of moving time and the 12-week average is 142.0 km
- **THEN** the stats line reads `this week 84.2 km · 2 rides · 4:12:30 · ▼ 41% vs avg · avg 142.0 km/wk`

#### Scenario: No rides this week
- **WHEN** there are no rides yet this week and the 12-week average is 100 km
- **THEN** the stats line shows `this week 0.0 km · 0 rides · ▼ 100% vs avg`, without a moving time

#### Scenario: Month labels
- **WHEN** the 12 weeks run from mid-September to early December
- **THEN** the axis row shows `Sep` under the first bar, and `Oct`, `Nov` and `Dec` under the bars of the weeks that contain the 1st of those months

#### Scenario: Not shown beside the panel
- **WHEN** the terminal is wide enough for the side panel
- **THEN** no band is shown above the table; the panel's own weekly chart is shown instead

### Requirement: Opening a ride
Pressing `Enter` on a selected ride SHALL open the ride detail screen for that ride, as described in `ride-detail`. `Esc` SHALL return to the feed with the same selection, search, filters, sort, header cursor and scroll position.

#### Scenario: Open and return
- **WHEN** the user opens the 40th ride and presses `Esc`
- **THEN** the feed shows the 40th ride selected, with the scroll position and filters as before

#### Scenario: Sort survives opening a ride
- **WHEN** the feed is sorted by HR ascending, and the user opens a ride and presses `Esc`
- **THEN** the feed is still sorted by HR ascending, with the same cursor column

#### Scenario: Opens ride detail
- **WHEN** the user presses `Enter` on a ride
- **THEN** the ride detail screen opens on its Overview tab for that ride

### Requirement: Sort menu
Pressing `S` in the feed SHALL open a sort menu listing every sortable field in column order: date, type, name, distance, moving time, elevation, average speed, average HR, average power, PR count and relative effort, whether or not the field is shown in the table. The current sort field SHALL be marked with its direction (`▼` or `▲`). `j`/`↓` and `k`/`↑` move through the list, `Enter` sorts by the highlighted field (or reverses the direction when it is already the sort field, as `s` does), and `Esc` closes the menu without changing the sort. Choosing a field keeps the selected ride selected. While the menu is open, other feed keys SHALL NOT act. A sort on a field not shown in the table SHALL be shown in the summary line, as described in "Column sorting". `S` SHALL be listed in the feed's help.

#### Scenario: Sort by a hidden field
- **WHEN** the side panel is shown, so HR is not in the table, and the user presses `S`, moves to `HR` and presses `Enter`
- **THEN** the feed is sorted by HR, highest first, and the summary line shows `sort: HR ▼`

#### Scenario: Reverse from the menu
- **WHEN** the feed is sorted by distance, descending, and the user chooses `Distance` in the menu
- **THEN** the feed is sorted by distance, ascending

#### Scenario: Cancel
- **WHEN** the user opens the menu, moves to `RE` and presses `Esc`
- **THEN** the menu closes and the sort is unchanged

#### Scenario: Selection kept
- **WHEN** the third ride is selected and the user sorts by elevation from the menu
- **THEN** the same ride is still selected, at its new position
