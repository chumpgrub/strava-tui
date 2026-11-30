## ADDED Requirements

### Requirement: Column sorting
The feed SHALL let the user sort the table by any titled column: date, name, distance, moving time, elevation gain, average speed, average heart rate, average power, PR count and relative effort.

**Header cursor.** The table header SHALL always mark one column title as the cursor column, with an underline, so the user can see which column `s` will act on. `←` and `→` SHALL move the cursor to the previous or next visible titled column, stopping at the first and last without wrapping around. The untitled indoor/outdoor icon column SHALL be skipped. When the feed is first shown in a session, the cursor SHALL be on the date column. Moving the cursor SHALL NOT change the order of the rows.

**Sorting.** Pressing `s` SHALL sort the feed by the cursor's column. When that column is not the current sort column, the first direction SHALL be descending (newest, largest or most first) for every column except the name, which SHALL sort A→Z. Pressing `s` on the current sort column SHALL reverse the direction. The default sort SHALL be date, descending.

**Ordering rules.**
- Name ordering SHALL ignore case.
- A missing value (one shown as a muted `—`) SHALL sort after every present value, in both directions.
- Average power on outdoor rides, shown blank, SHALL be treated as missing.
- A PR count of zero, shown blank, SHALL sort as the value 0, not as missing.
- Rides with equal values SHALL be ordered by start time, newest first, in both directions.

**Indicator.** The sorted column's title SHALL show `▼` when descending, or `▲` when ascending (for the name, `▲` means A→Z). Every titled column SHALL have room for its title and the arrow without truncation. When the sort is not the default, and the sorted column has been dropped because the terminal is too narrow, the line above the table SHALL show the sort, for example `sort: RE ▼`, together with any search and filter summary.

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

#### Scenario: Cursor skips the icon column
- **WHEN** the cursor is on Name and the user presses `←`
- **THEN** the cursor moves to Date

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

## MODIFIED Requirements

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
