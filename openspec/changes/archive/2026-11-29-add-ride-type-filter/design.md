## Context

The current environment filter is `Filters.env: "all" | "outdoor" | "indoor"` in `src/feed/filter.ts`. `applyFilters` matches it with `isIndoor` from `src/ride.ts` (sport type `VirtualRide` or the trainer flag), and `describeFilters` puts it first in the summary. `FilterPanel` cycles a fixed `ENV_OPTIONS` list. The Bike field's options are already built from cached data (`bikeOptions(gear, rides)`), and the panel receives `rides` for that. The seven ride sport types live in `RIDE_SPORT_TYPES` in `src/db/repo.ts`. See proposal.md for the motivation and `specs/ride-feed/spec.md` for the required behaviour.

## Goals / Non-Goals

**Goals:**
- One mapping from a ride to its type, shared by matching and by building the choices, so the two can't disagree about which rides are "road".
- Matching stays a pure function in `filter.ts`, covered by unit tests.

**Non-Goals:**
- No change to the 🏠/🚴 icon, the feed columns or the repository query.

## Decisions

### A ride's type category

`src/ride.ts` gains:

```ts
type OutdoorType = "road" | "gravel" | "mtb" | "ebike" | "emtb" | "velomobile";
const OUTDOOR_TYPES: readonly { id: OutdoorType; label: string; sportType: string }[] = [
  { id: "road", label: "road", sportType: "Ride" },
  { id: "gravel", label: "gravel", sportType: "GravelRide" },
  { id: "mtb", label: "mtb", sportType: "MountainBikeRide" },
  { id: "ebike", label: "e-bike", sportType: "EBikeRide" },
  { id: "emtb", label: "e-mtb", sportType: "EMountainBikeRide" },
  { id: "velomobile", label: "velomobile", sportType: "Velomobile" },
];
function rideCategory(r): "indoor" | OutdoorType | undefined;
```

`rideCategory` returns `"indoor"` when `isIndoor(r)`. Otherwise it looks up the sport type in `OUTDOOR_TYPES`. It returns `undefined` only for a sport type the sync would never store. Because `isIndoor` is checked first, a trainer `Ride` is indoor and never road, which is what the spec requires.

The list order is the display order the spec gives. Ids are kept separate from labels so a label such as `e-bike` can change later without touching stored state or tests.

### Filter model

`Filters.env` is replaced by `Filters.type: TypeFilter`, where `TypeFilter = "all" | "indoor" | "outdoor" | OutdoorType`, and the default is `"all"`. Matching works like this:
- `all` matches every ride.
- `outdoor` matches `!isIndoor(r)`.
- Every other value matches `rideCategory(r) === f.type`.

`isFiltered` checks `f.type !== "all"`. `describeFilters` pushes the type's label in the same first position `env` had, so `filters: indoor` reads exactly as it does today.

Alternatives considered:
- Keeping `env` and adding `sportType`. Rejected because the user chose a single Type field, and two fields would allow contradictory pairs such as indoor + mtb.
- Storing the raw Strava sport type (`"MountainBikeRide"`). Rejected because `indoor` and `outdoor` aren't sport types, and a trainer `Ride` would need a special case at every use.

### Choices in the panel

`typeOptions(rides, current)` sits next to `bikeOptions` in `FilterPanel.tsx`. It always returns all, indoor and outdoor. After those it returns each entry of `OUTDOOR_TYPES` for which some ride has `rideCategory(r) === id`, or whose id equals `current`, in the list's order. It does one pass over the rides into a `Set`, memoised on `rides` and the applied type like `bikeOptions`.

The field is relabelled "Type" and keeps Environment's slot between Date range and Bike, so the panel's field order and `↑`/`↓` behaviour are unchanged.

## Risks / Trade-offs

- **[A ride's Strava sport type is wrong, e.g. a gravel ride saved as `Ride`]** The filter follows Strava's type, so such a ride shows under road. → That's the athlete's data, and fixing the type on Strava fixes it at the next sync.
- **[The order of the choices changes]** It was all, outdoor, indoor and becomes all, indoor, outdoor, …, so the existing UI tests that press `→` a fixed number of times have to be updated. → Covered in the tasks. Filters aren't persisted, so no user state depends on the old order.
- **[An unknown sport type appears]** Strava adds a new ride type that the sync starts storing. → `rideCategory` returns `undefined`. The ride still matches all and outdoor (or indoor via the trainer flag), and no choice is offered for it until it's added to `OUTDOOR_TYPES`.

## Migration Plan

No data or config migration, because filters live only for the session. Rollback is reverting the change.
