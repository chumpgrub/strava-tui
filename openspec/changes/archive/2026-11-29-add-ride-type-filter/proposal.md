## Why

Today the filter panel can only split rides into indoor and outdoor. An athlete who rides road, mountain bike and gravel can't narrow the feed to "just my MTB rides" or "just road rides", even though every cached ride already carries its Strava sport type. Because the data is already in the cache, the filter can work offline and needs no API requests.

## What Changes

- **Type replaces Environment:** the filter panel's Environment field becomes a single **Type** field. Its choices are:
  - **all**
  - **indoor**: virtual rides and anything recorded on a trainer
  - **outdoor**: everything that isn't indoor
  - one choice for each outdoor ride type: **road** (`Ride`), **gravel** (`GravelRide`), **mtb** (`MountainBikeRide`), **e-bike** (`EBikeRide`), **e-mtb** (`EMountainBikeRide`) and **velomobile** (`Velomobile`).
- **Outdoor types only cover outdoor rides:** a `Ride` recorded on a trainer counts as **indoor**, not **road**, so each ride matches exactly one of indoor or one outdoor type, the same split the 🏠/🚴 icon shows.
- **Only types present are offered:** the outdoor types listed are the ones with at least one cached outdoor ride, in the fixed order above. **all**, **indoor** and **outdoor** are always listed, and so is the type currently applied, even if no rides of it remain.
- **One type at a time:** `←`/`→` cycle the choices, like Date range and Bike.
- **Summary:** the line above the table shows the chosen type's label, for example `filters: mtb · last 90 days`.
- **BREAKING (UI only):** the panel field is renamed from Environment to Type. Filters aren't persisted, so there is nothing to migrate.

Out of scope: picking several types at once; types for indoor rides (virtual vs. trainer); a column or icon per type in the feed table; new filters for other columns.

## Capabilities

### New Capabilities
<!-- none -->

### Modified Capabilities
- `ride-feed`: in the "Filter panel" requirement, the environment filter is replaced by the type filter. The requirement now covers its choices, how they're grouped, which ones are listed, and how they appear in the summary.

## Impact

- **Code:**
  - `src/feed/filter.ts`: the `env` filter becomes a ride-type filter, with matching, `isFiltered` and `describeFilters` updated.
  - `src/components/FilterPanel.tsx`: the Type field and its option list, built from the cached rides.
  - A small shared mapping from sport type to label, next to `isIndoor` in `src/ride.ts`.
- **Tests:** the filter unit tests and the feed UI filter tests that pick `indoor` / `outdoor` through the panel are updated for the new field and the order of its choices.
- **API usage / storage:** none. Matching uses the cached `sport_type` and `trainer` columns.
- **Dependencies:** none.
