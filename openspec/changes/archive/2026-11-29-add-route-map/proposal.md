## Why

The ride detail screen now has stats, charts, segments, zones and laps, but its Map tab is still a placeholder and the Overview has no route. Milestone 5 in PLAN.md draws the route on the braille canvas from milestone 4, so a ride can be seen where it happened as well as how it went. The map follows the Charts cursor, which shows where on the route a climb or a heart-rate spike was.

## What Changes

- **Route geometry** (`src/render/map.ts`): get the route from the `latlng` stream when it is cached, otherwise from the detail's `map.polyline`, otherwise from the summary's `summary_polyline`. Project it with Web Mercator and fit it to the canvas, keeping its proportions (braille dots are close to square, so fitting happens in dot space). Draw it as joined lines. The renderer is pure and has no Ink dependency.
- **Map tab:** replaces the placeholder with a full-size braille map of the route, with start and finish markers that don't rely on colour alone.
- **Colour by metric:** `c` cycles the route colour through none, speed, heart rate, power (indoor rides only) and grade, skipping metrics the ride has no data for. It uses a 6-step gradient and a legend line showing the metric and its low and high values. Colour needs the `latlng` stream, so a route drawn from a polyline is shown uncoloured.
- **Zoom and pan:** `+`/`=` and `-` zoom in and out by a factor of 2 (1× to 64×) around the centre of the view, `H`/`J`/`K`/`L` pan by a quarter of the view, and `0` resets to the fitted view.
- **Cursor sync:** the Map tab shows the shared chart cursor (a stream sample index) as a marker on the route. `h`/`l` and `←`/`→` move it with the same steps as on the Charts tab, and `g`/`G` jump to the start and end, so moving the cursor on either tab moves it on both. When the cursor leaves a zoomed view, the view pans to keep it visible.
- **Overview route map:** a small uncoloured route map with start and finish markers, to the right of the stats grid. It is shown only when the terminal is wide enough for both.
- **Missing data:** indoor rides without GPS show "Indoor ride — no route", outdoor rides without GPS say the ride has no route, and the existing loading and error states apply while the `latlng` stream is missing. A cached summary polyline is drawn straight away, before streams load and while offline.

Out of scope: basemap tiles and OpenStreetMap outlines (a stretch goal in PLAN.md), colour themes (milestone 7), GPX export (milestone 7), and segment highlighting on the map.

## Capabilities

### New Capabilities
- `route-map`: the route rendering contract: route source precedence, projection and fitting, line drawing and gaps, metric colouring and its gradient, markers, and the zoom and pan viewport.

### Modified Capabilities
- `ride-detail`: "Tabs and keys" adds the Map tab's keys and makes the cursor shared by the Charts and Map tabs. "Map placeholder" is removed. "Overview tab" adds the small route map. A new "Map tab" requirement covers the full map, colouring, zoom and pan, the cursor and missing-data states.

## Impact

- **Code:** new `src/render/map.ts` (polyline decoding, projection, fitting, viewport, drawing) and gradient colours in `src/render/palette.ts`. A new `src/screens/RideDetail/RouteMap.tsx` replaces the Map placeholder, and `Overview.tsx` gets the small map. `RideDetail.tsx` gets the map state (colour metric, zoom, centre) and new keys, with `RIDE_KEYS` updated for the help overlay. `BrailleView` gets a single-cell marker overlay for the map cursor. `DetailedActivity` in `src/api/types.ts` gets the `map.polyline` field.
- **API usage and database:** none. The `latlng` and `grade_smooth` streams, the detail and the summary polyline are already fetched and cached.
- **Dependencies:** adds `@mapbox/polyline` (and `@types/mapbox__polyline`), as the tech stack in PLAN.md says.
- **Performance:** a 4-hour ride has about 14,000 `latlng` points. Projection is O(n) and memoised per ride. Drawing is memoised per size, zoom, centre and colour metric, so moving the cursor only moves one marker cell.
