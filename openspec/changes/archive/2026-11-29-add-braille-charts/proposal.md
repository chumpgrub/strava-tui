## Why

The ride detail screen (milestone 3) shows stats, segments, zones and laps. Its Charts tab is still a placeholder, and the Overview has no elevation profile. Milestone 4 in PLAN.md adds the in-house braille renderer that both charts and the route map (milestone 5) are drawn with. It then uses that renderer for the stream charts and the elevation profile, so a ride can be read the way it can on the Strava web page.

## What Changes

- **Braille canvas** (`src/render/braille.ts`): a pixel canvas where each terminal cell holds 2×4 dots (Unicode braille U+2800–U+28FF). It supports setting dots, drawing lines and filling columns, with colour per cell where the last write wins. It renders to rows of coloured text runs. It is pure and has no Ink dependency, so the map in milestone 5 can reuse it unchanged.
- **Chart primitives** (`src/render/chart.ts`): line and area charts drawn from a numeric series against an x axis, with downsampling to the canvas width (min/max per dot column), breaks at pauses and missing values, a y-axis gutter with min and max labels, and x-axis tick labels.
- **Charts tab:** replaces the placeholder with stacked stream charts: elevation (area), speed, heart rate, power (indoor rides only) and cadence. Each one appears only when its stream exists. Charts share an x axis that `x` toggles between distance and time.
- **Shared cursor:** `h`/`l` (and `←`/`→`) move a vertical cursor one column, `H`/`L` move ten columns, and `g`/`G` jump to the start and end. A readout line shows distance, elapsed time and every charted value at the cursor. The cursor is stored as a stream sample index on the ride screen, so the map in milestone 5 can follow it.
- **Elevation profile on the Overview:** a small area chart of altitude against distance below the stats grid, with min and max elevation labels. It is hidden when the ride has no altitude or distance stream.
- **Missing data:** the Charts tab shows a loading indicator while streams load, the existing error reasons when they fail, and a muted note when the ride has no chartable streams. Charts that don't fit the terminal height are dropped from the bottom, and a muted note says how many are hidden.

Out of scope: the route map and its cursor sync (milestone 5), the fitness charts (milestone 6), colour themes (milestone 7), and grade or power-curve charts.

## Capabilities

### New Capabilities
- `braille-charts`: the braille canvas and chart rendering contract: dot addressing, colour precedence, downsampling, gaps, axis labels, and sizing to the available cells.

### Modified Capabilities
- `ride-detail`: "Tabs and keys" adds the Charts tab cursor and axis keys. "Map and Charts placeholders" becomes Map only. "Overview tab" adds the elevation profile. A new "Charts tab" requirement covers the stacked charts, cursor, readout and missing-data states.

## Impact

- **Code:** new `src/render/braille.ts` and `src/render/chart.ts`, a `BrailleView` Ink component in `src/components/`, `src/screens/RideDetail/Charts.tsx` replacing the Charts placeholder, an elevation profile in `Overview.tsx`, cursor state and new keys in `RideDetail.tsx` (`RIDE_KEYS` updated for the help overlay).
- **API usage and database:** none. Charts use streams that milestone 3 already fetches and caches.
- **Dependencies:** none new. The renderer is written in-house.
- **Performance:** a 4-hour ride has about 14,000 samples per stream. Downsampling is O(n) per chart and is memoised on stream data, axis and size, so moving the cursor doesn't recompute the charts.
