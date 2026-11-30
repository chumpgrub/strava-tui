## Why

The feed is always listed newest first, so questions like "which were my biggest climbs?", "my longest rides?" or "my hardest efforts?" mean scrolling through every ride and comparing numbers by eye. Every column is already cached locally, so the feed can re-order them instantly without any API requests. This is the first half of making the list's columns sortable and filterable; additional per-column filters are deferred.

## What Changes

- **Header cursor:** the feed's table header has a column cursor, shown as a dim underline on one column title. `←` / `→` move it across the visible columns, skipping the untitled indoor/outdoor icon column. It starts on the sorted column (Date).
- **`s` key:** sorts the feed by the column under the cursor. Pressing `s` again on the sorted column flips the direction. The first press sorts dates and numbers descending (biggest first) and the name A→Z.
- **Sort indicator:** the sorted column's title shows `▼` or `▲`. The `PRs` column widens from 3 to 4 cells so its title has room for the arrow.
- **Ordering rules:** missing values (`—`) sort last in both directions. Outdoor rides' blank power cells count as missing. A PR count of zero sorts as 0, not as missing. Ties are broken by start time, newest first. The name sort ignores case.
- **Selection is kept:** after the sort changes, the same ride stays selected and the list scrolls to its new position. A ride stored by sync is placed at its sorted position, and the current selection is kept.
- **Sorting by a hidden column:** if the terminal narrows and the sorted column is dropped, the sort stays in effect and the summary line above the table shows it (for example `sort: RE ▼`). The cursor moves to the nearest visible column.
- **Scope and lifetime:** the sort applies to the filtered and searched list, and it does not affect the weekly sparkline. It lasts for the session like the filters, survives opening a ride and returning, and is not persisted. `Esc` keeps clearing only the search. Sorting by Date again (descending) restores the default order.
- **Help:** the feed's key help lists `← / →` and `s`.

Out of scope: additional per-column filters (min/max ranges for time, elevation, HR and so on, or a query syntax); multi-column sorts; persisting the sort across launches; sorting other tables (laps, segments).

## Capabilities

### New Capabilities
<!-- none -->

### Modified Capabilities
- `ride-feed`:
  - "Feed reads from the local cache": newest first becomes the *default* order, and the scenario where a new ride arrives during viewing is qualified for other sorts.
  - "Keyboard navigation": adds `←` / `→` and `s`, and says they don't act while the search box or the filter panel has focus.
  - "Fuzzy search by name": matches are listed in the current sort order instead of always newest first.
  - A new "Column sorting" requirement covers the header cursor, directions, ordering of missing values and ties, kept selection, the indicator and summary for a hidden sorted column, and session lifetime.
  - "Opening a ride": returning to the feed also restores the sort.

## Impact

- **Code:** new `src/feed/sort.ts` (a pure comparator per column, with missing values last and the date tie-break). `src/feed/state.ts` gains the sort column and direction plus the header cursor column. In `src/feed/columns.ts` the `PRs` width goes from 3 to 4. `src/screens/Feed.tsx` handles `←`/`→`/`s`, sorts after `applyFilters`, keeps the selection in view and adds the summary text. `src/components/Table.tsx` draws the header cursor and the sort arrow. `FEED_KEYS` gets two help entries.
- **Layout:** one extra fixed cell for `PRs`, which can make a column drop at a slightly wider terminal width than before.
- **API usage / storage:** none. Sorting is done in memory on the cached rides, and the SQL query is unchanged.
- **Dependencies:** none.
