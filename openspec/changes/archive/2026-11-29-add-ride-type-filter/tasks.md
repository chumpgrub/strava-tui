## 1. Ride type mapping

- [x] 1.1 `src/ride.ts`: `OutdoorType`, `OUTDOOR_TYPES` (id, label, sport type, in display order: road, gravel, mtb, e-bike, e-mtb, velomobile) and `rideCategory(r)`. `rideCategory` returns `"indoor"` when `isIndoor`, otherwise the outdoor type for the sport type, or `undefined` if the sport type is unknown.
- [x] 1.2 Tests:
  - `VirtualRide` is indoor
  - a trainer `Ride` is indoor, not road
  - each outdoor sport type maps to its id
  - an unknown sport type gives `undefined`

## 2. Filter model

- [x] 2.1 `src/feed/filter.ts`: replace `Environment` / `Filters.env` with `TypeFilter` / `Filters.type` (default `"all"`), and update `applyFilters`, `isFiltered` and `describeFilters`. `describeFilters` shows the type's label first.
- [x] 2.2 Update the filter unit tests in `test/feed.test.ts` from `env` to `type`, and add:
  - mtb lists only outdoor `MountainBikeRide` rides
  - road excludes a trainer `Ride`, which is listed under indoor
  - outdoor still lists every non-indoor type
  - the summary shows `mtb · last 90 days`

## 3. Filter panel

- [x] 3.1 `src/components/FilterPanel.tsx`: add `typeOptions(rides, current)`. It always offers all, indoor and outdoor, then the outdoor types present in the cache plus the applied one, in `OUTDOOR_TYPES` order. The field is relabelled "Type" in Environment's slot, cycled with `←`/`→`, and `onApply` writes `type`.
- [x] 3.2 Panel option tests for `typeOptions`:
  - a cache of `Ride`, `VirtualRide` and `MountainBikeRide` gives all, indoor, outdoor, road, mtb
  - an applied gravel type with no gravel rides is still offered
  - a cache of only trainer `Ride`s offers no road

## 4. Feed UI tests

- [x] 4.1 Update `test/feedUi.test.tsx`'s existing filter tests ("filters combine with search", "opening a ride and returning…") for the Type field and its new order (indoor is now one `→` from all, outdoor two)
- [x] 4.2 Add a feed UI test: with road, mtb and virtual rides cached, choose mtb in the panel. Only the mtb rides are listed, the summary shows `filters: mtb`, and reopening the panel shows the Type field on mtb.

## 5. Checks

- [x] 5.1 Run `npm test`, the typecheck and the build
- [x] 5.2 Run `openspec validate add-ride-type-filter --strict`
