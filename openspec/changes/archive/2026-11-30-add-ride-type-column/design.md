## Context

The feed's columns are listed in `COLUMNS` in `src/feed/columns.ts`. One of them is `icon`, an untitled column 2 cells wide that holds 🏠/🚴. Sorting (`src/feed/sort.ts`) defines `SortColumn = Exclude<ColumnId, "icon">`, and `sortableColumns` and `effectiveCursor` skip `icon` by id. `DROP_ORDER` doesn't include the icon, so it's always shown. The Table renders each column's title through `headerTitle`, and `test/table.test.tsx` checks that every title except icon and name fits its width with the sort arrow.

`add-ride-type-filter` added `OUTDOOR_TYPES` and `rideCategory(r)` to `src/ride.ts`, and `typeLabel` to `src/feed/filter.ts`. The ride detail header in `RideDetail.tsx` prints `{🏠|🚴} {name}` on its first line and `date time · sportType · bike` on its second. See proposal.md for the motivation, and the delta specs for the required behaviour.

## Goals / Non-Goals

**Goals:**
- One source for a ride's type label and its sort position, shared by the column, the sort, the filter and the detail header.
- No special case left for an untitled column: every column becomes sortable.

**Non-Goals:**
- No change to the filter panel's choices or behaviour, the repository query, or the cache.

## Decisions

### Shared type helpers in `src/ride.ts`

`src/ride.ts` gains:
- `RideCategory = "indoor" | OutdoorType`.
- `RIDE_CATEGORIES`: indoor followed by the `OUTDOOR_TYPES` ids, in the filter's order. A category's index in this list is its sort key.
- `categoryLabel(c)`: `"indoor"`, or the label from `OUTDOOR_TYPES`.

`typeLabel` in `filter.ts` is rewritten on top of `categoryLabel`: `all` and `outdoor` stay as they are, and every other value uses `categoryLabel`. The filter panel and the column then can't disagree on a label such as `e-bike`.

Alternative considered: sorting on the label string with a custom comparator. Rejected because a numeric key fits the existing `Key = number | string | null` path in `sortRides` unchanged, and the order is clearly the list's order, not the alphabet.

### The column

The `icon` entry in `COLUMNS` is replaced in the same position by `{ id: "type", title: "Type", width: 10, align: "left" }`. 10 is the width of `velomobile`, and `Type ▲` is 6 cells, so the arrow fits. The cell is `{ text: categoryLabel(c) }`, or `MISSING` (muted `—`) when `rideCategory` returns `undefined`.

`DROP_ORDER` becomes `["type", "effort", "pr", …]`. Widening the always-shown part of the row by 8 cells would have pushed other columns out sooner on narrow terminals. Dropping Type first keeps today's layout at those widths and only costs the new column.

### Sorting

`SortColumn` becomes `ColumnId`, and the `icon` filtering in `sortableColumns` and `effectiveCursor` is removed. Both now just walk the visible columns. `KEYS.type` is `RIDE_CATEGORIES.indexOf(rideCategory(r))`, or `null` when the category is undefined, so unknown types fall into the existing "missing sorts last" rule. `firstDirection` returns `"asc"` for `name` and `type`.

When Type is dropped while the cursor is on it, `effectiveCursor` already falls back to the nearest visible titled column to its left, which is Date. The sort itself still applies, and the `sort: Type ▲` summary shows as it does for any hidden sort column, since the column title is "Type".

### Detail header

The first line becomes `{name}`. The second becomes `date time · {label} ({sportType}) · bike`, or `date time · {sportType} · bike` when there's no category. The label is computed with `rideCategory` and `categoryLabel`, the same as the column.

Alternative considered: `{label} · {name}` on the first line, where the icon was. Rejected because it puts a lower-case word ahead of the ride's name, and the second line already has a place for the sport type, so the two belong together.

## Risks / Trade-offs

- **[Tests rely on the icon]** `test/segmentHistoryScreen.test.tsx` skips the ride's title line by matching 🚴/🏠, and `test/rideDetail.test.tsx` expects `🏠 Zwift Climb`. → Both are updated in the tasks. The segment-history helper skips the header's first line instead of matching on an icon.
- **[Indoor rides lose their at-a-glance glyph]** A word is less scannable than an emoji. → Sorting by Type brings indoor rides together, and the label is what the filter uses, so the two match.
- **[Narrow terminals never see the type]** At widths where Type is dropped, the feed shows no indoor/outdoor marker at all, where the icon used to be always shown. → The user chose this. The filter panel and the detail header still show the type.

## Migration Plan

None: there's no stored state, and sort and filters only last for the session. Rollback is reverting the change.
