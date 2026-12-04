## Why

On a typical terminal the ride Overview stops well short of the bottom of the screen. At 120×40 an outdoor ride with a route and a short description uses about 29 of the 40 rows and leaves the rest blank. The elevation profile, the one region with a fixed size, is held at 5 rows even when there's room, so climbs read flatter than they could.

## What Changes

- When Highlights and Notes are both shown in full and rows are still spare, the elevation profile grows into them, from 5 rows up to at most 12. Past 12, the remaining rows stay blank below the tab's content.
- Highlights and Notes stay below the profile and move down as it grows. They don't change size.
- In the Details frame, a blank line separates the zone strip from the stats (or the FTP note) above it, so the strip reads as its own graphic. Details gets a row taller, and so does the Route frame beside it.
- The blank line is shown only when there's room. Always showing it would cost the profile at 80×24: today an outdoor ride with a zone strip fills the 15-row tab exactly (Ride and Details 10, a 3-row profile in its frame 5).
- How the regions shrink is otherwise unchanged. As the height shrinks, the profile first gives back its extra rows, down to 5. Then the blank line above the zone strip goes. Then Notes, Highlights and the profile itself give way in the existing order.
- Rides without an elevation profile (no altitude or distance stream, or streams still loading) are unchanged: nothing else grows, so blank rows can remain.

Options considered and not chosen:
- Growing the Route frame as well. That means stretching Details or leaving a gap under it, and it's more layout work for less gain.
- Always filling to the bottom of the screen. On a very tall terminal the profile would become a wall of braille.

## Capabilities

### New Capabilities
<!-- none -->

### Modified Capabilities
- `ride-detail`: in the Overview tab requirement, the Elevation paragraph says the profile grows from 5 up to 12 rows when there's room. The Details paragraph adds the blank line above the zone strip when there's room. The Height paragraph gives the new shrink order: profile extra rows, then the blank line, then the existing steps.

## Impact

- `src/screens/RideDetail/overviewLayout.ts`: the blank line above the zone strip when everything below fits in full with it; the spare rows after Notes go to the profile, capped at 12.
- `src/screens/RideDetail/Overview.tsx`: draws the blank line when the layout says so. It already draws the profile at `layout.elevationRows`.
- `test/overviewLayout.test.ts`: the base case's left column, route and profile heights change, and its "120×40" height of 31 is stale since the tab spacing change (30 now). New cases for the gap, growth, the cap and the shrink order. `test/rideDetail.test.tsx`: render tests for the gap and the taller profile; the short-terminal test sizes are rechecked against the new shrink order.
- No data, key, config or dependency changes.
