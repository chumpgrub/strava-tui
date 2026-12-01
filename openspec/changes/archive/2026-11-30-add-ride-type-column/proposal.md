## Why

The feed now filters by ride type (road, gravel, mtb, …), but each row only shows a 🏠/🚴 icon, so the athlete can't see a ride's type or group rides by it without opening the filter panel. Showing the type as a column that can be sorted turns the icon's indoor/outdoor split into the full type, using data that is already cached.

## What Changes

- **Type column replaces the icon:** the feed's untitled 🏠/🚴 icon column becomes a **Type** column in the same place, between Date and Name. Each row shows the ride's type label, the same one the filter uses: indoor, road, gravel, mtb, e-bike, e-mtb or velomobile. A ride whose sport type isn't recognised shows a muted `—`.
- **Sortable:** Type is a titled column, so the header cursor stops on it and `s` sorts by it. Its first direction is ascending, in the filter's order (indoor, road, gravel, mtb, e-bike, e-mtb, velomobile), and pressing `s` again reverses it. Unknown types sort as missing (last in both directions). Rides of the same type are ordered newest first, like every other tie.
- **Dropped first when narrow:** Type is the first column dropped when the terminal is too narrow, ahead of relative effort. Date, name and distance stay always visible. The icon used to be always visible.
- **Ride detail header:** the 🏠/🚴 icon before the ride name is removed. The type label is shown on the line below, next to the Strava sport type, e.g. `mtb (MountainBikeRide)`.
- **Spec wording:** the filter spec's "rides shown with the 🏠 icon" is reworded to describe indoor rides directly.
- **BREAKING (UI only):** the 🏠/🚴 icon is gone from the feed and the detail header. The cursor no longer skips a column between Date and Name: `←` from Name lands on Type.

Out of scope: separate types for indoor rides (virtual vs. trainer); colouring or icons per type; changing the filter panel's behaviour.

## Capabilities

### New Capabilities
<!-- none -->

### Modified Capabilities
- `ride-feed`: four requirements change. "Feed columns" swaps the icon for the Type column. "Responsive column layout" adds Type at the front of the drop order and stops always showing it. "Column sorting" adds Type as a sortable column with its order and first direction, and removes the icon-skipping rule. "Filter panel" rewords the indoor row of the type table and the "Indoor only" scenario without the icon.
- `ride-detail`: "Ride header" replaces the icon with the type label.

## Impact

- **Code:**
  - `src/feed/columns.ts`: the `icon` column becomes `type`, with a title, a width, a cell and a place at the front of the drop order. The `icon` special cases in `sortableColumns` and `effectiveCursor` are removed.
  - `src/feed/sort.ts`: `SortColumn` covers every column, and there's a sort key and first direction for `type`.
  - `src/ride.ts`: a label lookup and a type order shared by the column, the sort and the filter.
  - `src/screens/RideDetail/RideDetail.tsx`: the header.
- **Tests:** the column, layout and sort unit tests, the feed UI cursor test that skips the icon, `test/table.test.tsx`, and any detail-header tests that expect the icon.
- **API usage / storage:** none. Uses the cached `sport_type` and `trainer` columns.
- **Dependencies:** none.
