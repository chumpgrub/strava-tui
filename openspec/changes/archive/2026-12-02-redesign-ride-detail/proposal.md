## Why

The ride detail screen is the only screen left without the framed look the feed and segment history now use. Its Overview is a flat grid where every stat has the same weight, with the map, elevation profile and description floating loose below it, so the ride's headline numbers don't stand out and the tabs feel like a different app. Everything it shows is worth keeping; it needs structure, not less data.

## What Changes

- **Overview becomes a framed dashboard**:
  - A `Ride` tile strip (the feed's `Tiles`) with the headline numbers: distance, moving time, elevation, average speed and relative effort. Indoor rides use NP, IF and TSS (est.) in place of average speed and relative effort, which move to Details.
  - A `Details` frame with every other stat the grid shows today, plus stopped time (elapsed − moving).
  - A heart-rate zone strip inside Details: one stacked bar of time in HR zones with each zone's share, when HR data and zones exist.
  - A `Route` frame beside the tiles and Details, as tall as both.
  - An `Elevation` frame for the profile, titled with the gain and min–max altitude.
  - A `Highlights` frame listing the ride's PR and KOM/QOM efforts with their times, shown only when there are any.
  - A `Notes` frame for the description, shown only when there is one.
  - Stepped degradation by height: Notes and Highlights go first, then the elevation profile shrinks to 3 rows and goes, then the frames go bare (no borders). The route still depends on width, as today.
- **The other tabs get frames**, with the counts and state that sat on their own lines moved into the titles:
  - Segments: `Segments · 14 · 3 PRs` around the table.
  - Laps: `Laps · 6 · s splits` / `Splits (km) · 62 · s laps` around the table.
  - Map: `Map · 4× · Heart rate` around the map; readout and legend stay inside.
  - Charts: one frame per series, titled with its name, when the terminal is tall enough; otherwise unframed, as today.
  - Zones: `Heart-rate zones (bpm)` and `Power zones (W)` frames, side by side when the terminal is wide enough.
- The header (name, meta line, tab bar) stays unframed. No keys, data fetching or cached data change.

## Capabilities

### New Capabilities
<!-- none -->

### Modified Capabilities
- `ride-detail`: Overview layout (tiles, Details, zone strip, Route, Elevation, Highlights, Notes, height steps) and framing of the Map, Charts, Segments, Zones and Laps tabs.

## Impact

- `src/screens/RideDetail/*`: Overview rewritten; Map, Charts, Segments, Zones and Laps wrap their bodies in `Frame`; height and width budgets updated for the 2-row/2-column frame cost.
- `src/components/Frame.tsx`, `Tiles.tsx`, `StatGrid.tsx`, `ZoneBars.tsx`: reused; small additions (a stacked zone strip, a layout helper for the Overview steps).
- Tests for the ride detail tabs that match on rendered text need updating.
- No API, cache, or dependency changes.
