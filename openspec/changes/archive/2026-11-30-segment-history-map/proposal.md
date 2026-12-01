## Why

The segment history shows how fast each effort was, but not where the segment is or what it looks like. The athlete has to remember the segment from its name, or leave the history to find it on the ride's map. A small map that shows the segment within the surrounding roads, with the segment's elevation profile above it, would answer "which climb is this?" and "which way did I come into it?" from inside the history.

## What Changes

- **Segment panel:** the segment history gets a panel down its right side, next to the chart and the table, with the segment's elevation profile at the top and a map of the segment below it.
- **Map with context:** the map shows the selected effort's ride around the segment, not the whole ride. It frames the segment with roughly the segment's own size of surrounding route on each side (and a minimum amount for short segments). The segment is drawn in the accent colour and the rest of the route is dimmed. `▶` and `■` mark the segment's start and finish, so the direction of travel is clear. The map is static: no zoom or pan.
- **Map follows the selection:** the map shows the ride of the effort selected in the table and updates as `j`/`k`/`g`/`G` move the selection. The segment stays in the same place, and the run-in and run-out change with each ride.
- **Elevation profile of the segment:** altitude against distance into the segment, from its start to its finish only, drawn as a filled area plot like the Overview's profile. It describes the segment, so it stays the same as the selection moves. Altitude readings differ a lot between rides: in the cache, the same road reads 70 m apart on different devices, and a flat segment's 2–8 m of noise looks like a climb when each ride is scaled on its own. So the profile is drawn from the effort with the densest altitude data, labelled as height above the segment's start (`+42 m`), on a scale of at least 10 m.
- **Frames:** the chart and table, the profile and the map are each drawn in a dimmed rounded border, titled `Efforts`, `Elevation` and `Map`. The table also stops 2 columns short of where it ends now, so the selected row's highlight stays inside its frame. The Segments and Laps tables get the same fix.
- **Missing data:** a ride without GPS shows a muted note instead of the map, and a segment with no altitude data on any ride shows a note instead of the profile. Each part of the panel works without the other.
- **Fits the terminal:** on narrow terminals the panel is left out before anything else. The chart and table keep their current rules. When the panel is shown, the table gets narrower: ride names truncate sooner, and power and HR are dropped earlier.
- **No API calls:** the segment's path and profile come from the cached `latlng`, `altitude` and `distance` streams, using the effort's `start_index` and `end_index`.

Out of scope: zooming or panning the panel's map; jumping from the panel to the Map tab; showing several efforts' routes at once; segments' own polylines from Strava's segment endpoint; changing the bar chart, the summary line, coverage or live updates.

## Capabilities

### New Capabilities
<!-- none -->

### Modified Capabilities
- `segment-history`: "History contents" adds the segment panel to the layout. A new requirement, "History segment panel", covers the map (framing, highlight, start and finish markers, following the selection, static), the elevation profile, missing data and when the panel is left out.

## Impact

- **Code:**
  - `src/components/DataTable.tsx`: `fitColumns` counts the `›` marker, so tables (the history's, Segments and Laps) end where they're told to.
  - `src/render/chart.ts`: an optional minimum y span for `plotChart`.
  - `src/render/map.ts`: a way to draw a range of samples highlighted with the rest of the route dimmed, segment start and finish markers in place of the ride's, and a viewport that frames a padded box rather than the whole route.
  - `src/screens/RideDetail/SegmentHistory.tsx`: the panel beside the chart and table, the width split, and the layout rules for leaving it out.
  - `src/screens/RideDetail/segmentTrack.ts` (new): the selected effort's route slice, and the segment's profile from the densest effort, taken from cached streams.
  - `src/screens/RideDetail/RideDetail.tsx`: passing the selected effort's ride streams to the history.
- **Tests:** map rendering (highlight, markers, framing), the segment slice, and screen tests for the panel, its notes and the narrow-terminal rule.
- **API usage / storage:** none. Everything comes from cached streams. A ride whose streams aren't cached shows the missing-data notes; the panel does not fetch.
- **Dependencies:** none.
