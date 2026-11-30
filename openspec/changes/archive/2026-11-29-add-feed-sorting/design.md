## Context

The feed's order comes from `listFeedRides` in `src/db/repo.ts` (`ORDER BY start_date_utc DESC, id DESC`), and `Feed.tsx` keeps it through `applyFilters`, which preserves order. Feed UI state (`FeedUiState` in `src/feed/state.ts`) is owned by `App`, so anything stored there already survives opening a ride. The selection is tracked by `selectedId`, with `selectedIndex` as a fallback, and `resolveIndex` / `resolveOffset` recompute the row and scroll window on every render. The header and rows are drawn by `src/components/Table.tsx` from a `Layout` built by `layoutColumns` in `src/feed/columns.ts`, which drops columns in `DROP_ORDER` when the terminal is narrow. Feed keys are handled in one `useInput` that is already inactive while the search box or the filter panel has focus. See proposal.md for the motivation and `specs/ride-feed/spec.md` for the required behaviour.

## Goals / Non-Goals

**Goals:**
- Sorting is a pure function in `src/feed/sort.ts`, tested without Ink.
- The default sort gives exactly the order the SQL query gives today, so nothing changes for a user who never presses `s`.
- No new state outside `FeedUiState`, and no change to the repository or schema.

**Non-Goals:**
- No sorting in SQL. Filters and search already run in memory over every cached ride, and sorting a few thousand rows on a key press is well under a millisecond.
- No generic sortable-table component shared with the ride screen's tables. Those tables can adopt `sort.ts` later.

## Decisions

### Sort model and comparator

```ts
type SortColumn = Exclude<ColumnId, "icon">;
interface FeedSort { column: SortColumn; dir: "asc" | "desc" }
const DEFAULT_SORT: FeedSort = { column: "date", dir: "desc" };
```

`sortRides(rides, sort) → FeedRide[]` returns a new array. Each column has a key extractor that returns `number | string | null`:

| Column | Key |
|---|---|
| date | `startDateUtc` (the same key the SQL uses) |
| name | `name` |
| distance, time | `distanceM`, `movingTimeS` (never null) |
| elevation, speed, hr | the raw value, or null |
| power | `avgWatts` for indoor rides (`isIndoor`), otherwise null |
| pr | `prCount` (0 stays 0, null stays null) |
| effort | `sufferScore` |

The comparator does three things in order:
1. Null keys go last, whichever the direction.
2. Present keys are compared and the result is negated for `desc`.
3. Ties fall back to `startDateUtc` descending, then `id` descending. This fallback is never negated.

Because of step 3, the default sort reproduces the SQL order exactly, and the result doesn't depend on the input order or on whether `Array.prototype.sort` is stable.

Names are compared with one module-level `Intl.Collator(undefined, { sensitivity: "base", numeric: true })`. It ignores case as the spec requires, and it also puts "Ride 2" before "Ride 10" and sorts accented letters next to their base letters.
- *Alternative considered:* `toLowerCase()` with `<`. Rejected because it sorts "Ride 10" before "Ride 2" and puts "Évora" after "Zwift".

`firstDirection(column)` returns `"asc"` for name and `"desc"` for every other column. `nextSort(current, column)` flips the direction when `column` is already the sort column. Otherwise it returns `{ column, dir: firstDirection(column) }`.

### State

`FeedUiState` gains two fields:
- `sort: FeedSort`, which defaults to `DEFAULT_SORT`
- `cursor: SortColumn`, which defaults to `"date"`

Both live in `INITIAL_FEED_STATE`, so they last for the session and come back when the user returns from a ride without extra work.

### Feed pipeline and selection

`visible = useMemo(() => sortRides(applyFilters(...), state.sort), [..., state.sort])`. The sort runs after the filters, so it costs nothing extra when they exclude most rides. The sparkline still reads `props.rides`, so the sort doesn't touch it.

On `s` the handler writes the new sort and also pins the selection:

```ts
setState((s) => ({ ...s, sort: nextSort(s.sort, s.cursor), selectedId: ids[index] }));
```

Pinning matters because `selectedId` can be undefined: at startup, and after a search or filter change, the selection is held only by `selectedIndex`. Without the pin, a re-sort would keep row 0 instead of the ride the user was looking at. The scroll position needs no extra code. On the next render `resolveIndex` finds the ride's new row, and `resolveOffset` moves the window so that row is visible.

Rides stored by sync get the same treatment. `props.rides` changes, the memo sorts again, and the selection is kept by id as it is today.

### Header cursor and visible columns

`←` / `→` move `cursor` through the titled columns **that are currently visible** (`layout.columns` minus `icon`), stopping at either end. If a resize drops the cursor's column, Feed derives an effective cursor at render time: the nearest visible titled column to its left in display order. Date and Name are never dropped, so one always exists. The effective cursor is written back to state on the next `←`, `→` or `s`, not in a render-time effect.
- *Alternative considered:* rewriting `cursor` in an effect when the layout changes. Rejected because it schedules an extra render on every resize and can fight with a resize that happens while the user is typing a key.

`s` acts on the effective cursor, so the user sorts the column they see underlined.

### Header rendering and widths

`Table` gets two new props, `sort` and `cursor`. The cursor column's title renders with `underline`. The sorted column's title gets an arrow next to it: after the title for left-aligned columns (`Date ▼`, `Name ▲`), and before it for right-aligned ones (`▼HR`, `▲Dist`). That way the arrow sits on the side away from the column's values, and the title stays lined up with them.

Fit check:

| Column | Width | Title with arrow | Fits? |
|---|---|---|---|
| Date | 11 | `Date ▼` (6) | yes |
| Name | ≥ 10 | `Name ▲` (6) | yes |
| Dist | 9 | `▼Dist` | yes |
| Time | 8 | `▼Time` | yes |
| Elev | 9 | `▼Elev` | yes |
| Speed | 10 | `▼Speed` | yes |
| HR | 4 | `▼HR` | yes |
| Power | 6 | `▼Power` (6) | exactly |
| PRs | 3 | `▼PRs` (4) | no |
| RE | 4 | `▼RE` | yes |

`PRs` is the only header that doesn't fit, so it widens to 4. A table test asserts every title-plus-arrow fits its width, so a future title change can't silently truncate one.

### Summary line

`Feed` computes `sortHidden = !isDefaultSort(sort) && !layout.columns.some((c) => c.id === sort.column)`. When it's true, `sort: <Title> ▼|▲` is added to the summary parts, and the summary line is shown. The `overhead` row count already accounts for that line. Column titles come from `COLUMNS`, so the summary text matches the header (`sort: RE ▼`).

### Help

`FEED_KEYS` gains `["← / →", "choose column"]` and `["s", "sort by column / reverse"]`, placed after `PgDn / PgUp`.

## Risks / Trade-offs

- **[`▼` / `▲` are East Asian "ambiguous width"]** Terminals configured for CJK ambiguous-width rendering show them two cells wide, which could push a title by one cell. → Ink measures them as one cell, as most terminals do. In the affected terminals the title is clipped by `truncate-end` rather than wrapping the table. Accepted.
- **[The underline is invisible in some terminals or fonts]** → The arrow still shows the sort, and the cursor's only job is choosing the next `s` target. If it proves hard to see, the title can switch to bold+underline without a spec change.
- **[`PRs` gets one cell wider]** Columns now drop at a terminal one column wider than before. → Negligible. The drop order is unchanged.
- **[Re-sorting a filtered list of thousands on every sync page]** During backfill `props.rides` changes once per saved page. → Sorting about 5,000 rows is sub-millisecond, and filtering already happens at the same point.

## Migration Plan

No data or config migration. With the default sort the order is the same as today. Rollback is reverting the change.
