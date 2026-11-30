## 1. Sorting logic

- [x] 1.1 `src/feed/sort.ts`: `SortColumn`, `FeedSort`, `DEFAULT_SORT`, `isDefaultSort`, `firstDirection` (name `asc`, everything else `desc`), `nextSort(current, column)`, and `sortRides(rides, sort)`. `sortRides` uses a key extractor per column (power is null for outdoor rides, a PR count of 0 stays 0), puts nulls last in both directions, compares names with a module-level `Intl.Collator` (`sensitivity: "base"`, `numeric: true`), and breaks ties by `startDateUtc` then `id`, both descending and never reversed. It returns a new array.
- [x] 1.2 Sort tests in `test/feed.test.ts`:
  - the default sort reproduces the repository's order
  - elevation descending, then ascending
  - names `alpine climb` / `Big Loop` / `coffee spin` sort A→Z, and `Ride 2` comes before `Ride 10`
  - missing HR is last in both directions
  - power puts every outdoor ride last
  - PRs ascending: zeros first and nulls last
  - three equal REs come out newest first in both directions
  - `nextSort` flips the sort column and uses `firstDirection` for a new column
  - the input array is not mutated

## 2. State and columns

- [x] 2.1 `src/feed/state.ts`: add `sort: FeedSort` (default `DEFAULT_SORT`) and `cursor: SortColumn` (default `"date"`) to `FeedUiState` and `INITIAL_FEED_STATE`
- [x] 2.2 `src/feed/columns.ts`: widen `PRs` from 3 to 4. Add a helper that lists the visible titled columns of a `Layout` (excluding `icon`), and one that resolves the effective cursor (the nearest visible titled column to the left when the stored cursor is dropped)

## 3. Table header

- [x] 3.1 `src/components/Table.tsx`: take `sort` and `cursor` props. Underline the cursor column's title. Show `▼`/`▲` after left-aligned titles and before right-aligned ones.
- [x] 3.2 Table tests in `test/table.test.tsx`:
  - the cursor title is underlined and the sort arrow is placed as described in 3.1
  - every column's title plus arrow fits its width, checked over all of `COLUMNS`

## 4. Feed screen

- [x] 4.1 `src/screens/Feed.tsx`: sort `applyFilters`' result with `sortRides` in the same memo, adding `state.sort` to its dependencies. The sparkline keeps using all rides.
- [x] 4.2 `←`/`→` move the cursor through the visible titled columns, starting from the effective cursor and stopping at either end. `s` sets `sort: nextSort(sort, effectiveCursor)`, writes back the effective cursor, and pins `selectedId: ids[index]`. These keys stay in the existing `useInput`, so they are inactive while search or the filter panel has focus.
- [x] 4.3 Summary line: when the sort isn't the default and its column is not in the layout, add `sort: <Title> ▼|▲` to the summary parts and show the line, keeping the height `overhead` in step
- [x] 4.4 `FEED_KEYS`: add `← / →` "choose column" and `s` "sort by column / reverse" after `PgDn / PgUp`

## 5. Feed UI tests

- [x] 5.1 `test/feedUi.test.tsx` (ink-testing-library):
  - `→`×4 then `s` sorts by Elev with `▼`, and a second `s` shows `▲`
  - `←` from Name lands on Date, and `←` on Date stays put
  - moving the cursor alone doesn't re-order rows
  - the 3rd ride stays selected after sorting by distance, and a ride that moves to row 300 is scrolled into view
  - `s` typed into the open search box goes into the text
  - `Esc` clears the search but keeps the HR sort
  - sorting by Date again restores newest first
- [x] 5.2 Narrow terminal: with the feed sorted by RE, shrink until RE drops. The order is kept, the summary shows `sort: RE ▼`, the cursor sits on a visible column, and `s` acts on that column.
- [x] 5.3 Sync and navigation in `test/app.test.tsx` (or `feedUi`):
  - a ride stored while sorted by distance appears at its sorted row, and the selection is kept
  - sorting by HR ascending, opening a ride and pressing `Esc` comes back with the same sort and cursor
  - help lists `← / →` and `s`

## 6. Checks

- [x] 6.1 Run `npm test`, the typecheck and the build
- [x] 6.2 Run `openspec validate add-feed-sorting --strict`
