## 1. Shared type helpers

- [x] 1.1 `src/ride.ts`: add `RideCategory`, `RIDE_CATEGORIES` (indoor followed by the `OUTDOOR_TYPES` ids, in filter order) and `categoryLabel(c)`. Rewrite `typeLabel` in `src/feed/filter.ts` on top of `categoryLabel`.
- [x] 1.2 Tests in `test/ride.test.ts`:
  - `RIDE_CATEGORIES` is indoor, road, gravel, mtb, ebike, emtb, velomobile
  - `categoryLabel` gives `indoor`, `e-bike`, `e-mtb`, …
  - the existing filter summary tests still pass

## 2. Type column

- [x] 2.1 `src/feed/columns.ts`: replace the `icon` column with `type` (title "Type", width 10, left-aligned) in the same position. The cell shows the category label, or a muted `—` for an unknown sport type. Put `type` first in `DROP_ORDER`.
- [x] 2.2 Update the column and layout tests in `test/feed.test.ts`:
  - the narrow layout keeps date, name and distance, without type
  - a width just short of every column drops type and keeps RE
  - cells: `indoor` for a `VirtualRide` and for a trainer `Ride`, `mtb` for an outdoor `MountainBikeRide`, a muted `—` for an unknown sport type
- [x] 2.3 `test/table.test.tsx`: the "every title fits" test drops its `icon` skip and covers Type with both arrows

## 3. Sorting

- [x] 3.1 `src/feed/sort.ts`: set `SortColumn` to `ColumnId`, add `KEYS.type` (the index in `RIDE_CATEGORIES`, or `null` when unknown), and have `firstDirection` return `"asc"` for type. In `src/feed/columns.ts`, remove the `icon` special cases from `sortableColumns` and `effectiveCursor`.
- [x] 3.2 Sort unit tests:
  - type ascending is indoor, road, gravel, mtb, each group newest first
  - `nextSort` onto type starts ascending, and a second `s` reverses it
  - an unknown sport type is last in both directions
  - `sortableColumns` includes type between date and name, and `effectiveCursor` falls back from a dropped type to date
- [x] 3.3 `test/feedUi.test.tsx`:
  - rewrite "the cursor skips the icon column…" so `←` from Name lands on Type, then Date, and stops there
  - add a test: with road, mtb, gravel and virtual rides, move the cursor to Type and press `s`. The rows go virtual, road, gravel, mtb and the title shows `Type ▲`. Pressing `s` again gives mtb first and `Type ▼`.
  - fix any existing tests whose `→` counts from Date assumed the icon was skipped

## 4. Ride detail header

- [x] 4.1 `src/screens/RideDetail/RideDetail.tsx`: drop the icon from the title line, and show `{label} ({sportType})` in place of the sport type on the second line, or the sport type alone when it has no category
- [x] 4.2 Update `test/rideDetail.test.tsx` (`🏠 Zwift Climb` becomes a title without an icon plus `indoor (VirtualRide)`) and the `line` helper in `test/segmentHistoryScreen.test.tsx`, which skips the title line by matching the icon

## 5. Checks

- [x] 5.1 `grep` src/ and test/ for 🏠, 🚴 and `"icon"`: none left except unrelated fixtures (e.g. the GPX file-name test)
- [x] 5.2 Run `npm test`, `npm run typecheck` and `npm run build`
- [x] 5.3 Run `openspec validate add-ride-type-column --strict`
