## Context

See proposal.md for the motivation and specs/segment-history/spec.md for the required behaviour.

Current state the design builds on:

- **Streams.** Every ride's streams are cached in SQLite (gzipped JSON per type) and read one type at a time with `repo.readStream(id, type)`. They are fetched with no `resolution` parameter, so they hold every sample, and an effort's `start_index`/`end_index` index straight into them. `getActivityDetail(id).streamsFetchedAt` says whether a ride's streams were fetched. The detail service calls its `subscribe` listeners with the ride ID whenever a fetch for that ride finishes, the streams-only backfill included.
- **Map.** `render/map.ts` projects `latlng` to Web Mercator unit coordinates (`routeFor` → `Route`, matched to stream samples), and `drawRoute` draws a `Route` on a braille canvas at a `Viewport` (`zoom`, `centre`). The scale is `fit(route bbox) × zoom`, and `zoom` can be any positive number. Lines wholly off the canvas are skipped. Markers are `▶`, `■` and `◆` (`MARKERS`) at the route's first and last valid points.
- **Profile.** The Overview tab draws altitude against distance with `plotChart(..., kind: "area")`. `plotChart` accepts a narrower `gutter` than the shared `GUTTER` (9).
- **History layout.** `SegmentHistory` draws the header, the summary, the chart (from `historyLayout`) and the `DataTable`, all `width` columns wide (the screen width less 2). `RideDetail` computes the chart window's capacity from the same width.

## Goals / Non-Goals

**Goals:**
- Pure functions for everything the scenarios test: the segment slice from a ride's streams, the map framing, highlighted drawing, and the panel layout.
- No change to how the Map tab or the Overview look or behave.
- Reading the selected ride's streams must cost less than a keypress feels like, even on long rides.

**Non-Goals:**
- A general split-pane layout component. The panel is laid out inside `SegmentHistory`.
- Caching decoded streams across rides. Only the selected ride's streams are kept.

## Decisions

### Segment slice: a pure module over a stream reader

A new `src/screens/RideDetail/segmentTrack.ts` holds `segmentTrack(effort, streamsFetched, read)`, where `streamsFetched` comes from the ride's `streamsFetchedAt` and `read` is `(type) => values | undefined` (the repo's `readStream` bound to the effort's ride). It returns one of:

- `{ kind: "uncached" }`: the ride's streams were never fetched.
- `{ kind: "unplaced" }`: `start_index`/`end_index` are missing, `start > end`, or `end` is past the end of the stream it indexes.
- `{ kind: "ok", route, from, to }`, where `route` is `routeFor({ latlng })` or null (no GPS).

It reads only `latlng`, not the ride's whole stream set. The profile is separate (next section), because it doesn't follow the selection.

Alternative considered: matching the segment by its `start_latlng`/`end_latlng` (from the effort's `raw_json`) to the ride's polyline. This works without streams, but it's ambiguous on loops (La Boucle's start equals its finish) and imprecise on a simplified polyline. Every ride has streams cached, so the indices are both exact and available.

### Profile: one per segment, from the densest effort

Altitude in the cache varies far more between rides than the segments do. On the same 1 km segment, start altitudes read 100–109 m on most rides and 179 m on one. A flat segment's 2–8 m range is mostly noise, and scaling each ride to its own range turns that noise into a different "climb" every time. The profile is therefore a property of the segment.

`segmentProfile(efforts, read)` (in `segmentTrack.ts`, with `read(activityId, type)`):

1. Ranks the efforts by samples per metre, `(end_index − start_index + 1) / distance_m`, which needs no stream read. Ties go to the newest. Older rides have far sparser streams (25–45 samples over 800 m against 200–300 on recent ones), and denser data is the better outline.
2. Walks that ranking and reads `altitude` and `distance` for each until one gives at least two usable samples over `from..to`. That's usually the first, so it's two stream reads.
3. Returns `{ x: distance − distance[from], y: altitude − altitude[from] }`, so the start is 0 m, or null when no effort has the data.

`useSegmentProfile(repo, efforts)` memoizes it on the efforts array, which `useSegmentEfforts` already re-reads (coalesced to 250 ms) whenever a fetch finishes. A ride whose streams arrive can therefore become the profile's source without extra wiring.

The y scale comes from a new optional `minYSpan` on `plotChart`: when `yMax − yMin` is smaller, `yMax` is raised to `yMin + minYSpan`. The profile passes 10 (its y values are metres, whatever the display units), so a flat segment sits low in the plot. Raising only the top, not centring, keeps the area anchored to the bottom like the Overview's profile. The other charts don't pass it and are unchanged.

Labels: `plotChart`'s usual top and bottom of the scale, through `elevation(v, units)` with a `+` on positive values: `+42 m` over `0 m`, or `+10 m` over `0 m` for a flat segment.

Alternatives considered:
- **The selected effort's ride, rescaled per ride:** this is what was built first. On real data the outline and labels jump between efforts by more than the segment's own height.
- **A fixed scale shared by every effort, still per ride:** steadies the axis but the outline still wobbles with each device's noise, and it costs two stream reads per effort to find the scale.
- **The median of every effort's profile:** smooths noise, but it needs every effort's streams read and resampled, and the result is no single ride's measurement.
- **Strava's segment endpoint (its elevation profile):** an API call per segment, against the panel's no-requests rule.

### Reading the route: `useSegmentTrack` keyed by effort, refreshed by the ride's ID

`useSegmentTrack(repo, detail, effort)` memoizes `segmentTrack` on the effort's ID and a version counter. It subscribes to `detail` and bumps the version only when the listener's ride ID is the selected effort's `activityId`. This covers "Streams arrive while open" without re-reading on every unrelated backfill fetch (the backfill fetches rides continuously).

Moving between two efforts re-slices, but each move is one `readStream` call (gunzip and JSON parse). That's a few milliseconds even for a 5-hour ride. Not worth a cache.

### Framing: a viewport for a padded box

A new `framing(route, from, to, size)` in `map.ts` returns a `Viewport`:

1. Take the bounding box of the valid points `from..to`.
2. Pad it on every side by `max(extent, MIN_PAD)`, where `extent` is the larger of its width and height, and `MIN_PAD` is 500 m converted to projected units at the segment's latitude (`500 / (40 075 017 × cos φ)`).
3. Set `zoom = fit(route bbox) / fit(padded box)` for the given size, and `centre` = the padded box's centre.

`drawRoute` then works as it does for the Map tab, with no change to its transform. Using the larger dimension for padding keeps a north-south segment from getting a sliver of context east and west. Fitting to the panel's size means the box fills whichever dimension is tighter and gets more context in the other.

Alternatives considered:
- A fixed distance around the segment (e.g. 2 km): a 300 m sprint and a 15 km loop would get the same context, which is either too much or too little.
- Clipping the route to the box before drawing: unnecessary, since `drawRoute` already skips off-canvas lines.

### Drawing: a `highlight` option on `drawRoute`

`drawRoute` gets an optional `highlight: { from, to, color, dim }`:

- Draws the whole route in `dim`, then `from..to` in `color` on top, so the segment wins any cell it shares with the route (an out-and-back road, say).
- Puts the markers at `from` and `to` in place of the route's first and last points, with the same rules: `◆` when they share a cell, otherwise `▶` and `■` in `MARKER_COLORS`.
- Ignores `colour` (metric colouring) when present.

`dim` is a new muted palette entry (`ROUTE_DIM`) next to `ACCENT`. Without `highlight`, `drawRoute` behaves exactly as now, which the existing map tests pin.

Alternative considered: a two-value `Colouring` (segment and not segment). It would reuse the gradient path, but markers would still need a special case, and the draw order wouldn't let the segment win shared cells.

### Panel layout: `panelLayout(width, rows)`

A pure helper in `SegmentHistory.tsx` decides the split:

- **Width:** `panel = min(40, max(24, floor(width / 3)))`. The panel is shown only when `width − panel − 1 ≥ 50`, with one blank column between. At 100 columns (`width` 96) that's a 32-column panel and 63 columns for the chart and table. At 80 columns (`width` 76) it's 25 and 50. Below that, no panel.
- **Height:** all the rows below the summary line (`height − 2`). Each part's border takes 2 of them, and the profile and map rows returned are the ones inside the borders.
  - The profile gets `clamp(round(rows / 4), 3, 5)` rows and the map gets the rest, but at least 6.
  - With fewer than 13 rows (9 drawn plus two borders), the profile is dropped.
  - With fewer than 8 (6 drawn plus one border), the panel is dropped.
  - A note takes one row in place of the part it replaces.

`SegmentHistory` renders a row `Box`: the existing column (chart and table) at `width − panel − 1` on the left, and the panel column on the right. `historyLayout` is unchanged (the panel doesn't take vertical space). `RideDetail` computes the chart capacity from the left column's width through the same helper, so the bar window and the drawn chart agree.

### Frames: a titled border drawn by hand

The chart and table (`Efforts`), the profile (`Elevation`) and the map (`Map`) are each drawn in a rounded border, so the three parts read as separate panes. Ink's `Box` borders can't carry a title, so a small `Frame` component in `SegmentHistory.tsx` draws the top edge itself as text (`╭─ Title ───╮`) over a `Box` with `borderTop={false}`. The border lines are grey and dimmed, and the title is dimmed bold, so the frames recede behind the data.

A frame takes 2 columns and 2 rows (`FRAME`). `SegmentHistory` sizes the chart and the table to `left − 2` and `historyLayout(height − 2)`, and `RideDetail` uses the same sizes for the chart window and the table's scroll offset. `panelLayout` subtracts the panel's two borders from its rows.

The border also showed that `DataTable` rows were 2 columns wider than the width passed to `fitColumns`, because the `›` marker wasn't counted. Without a border the extra columns went unseen (on the Segments and Laps tabs they spilled into the screen margin). With one, they pushed the right border out on the selected row. `fitColumns` now takes the table's whole width and subtracts `MARKER_WIDTH` itself, which fixes the history, Segments and Laps together.

Alternative considered: one border around the whole panel with a `├───┤` divider between the profile and the map. It saves 2 rows for the map, but a divider needs the same hand drawing, and three equal frames read more simply.

### Profile labels: a narrow gutter

The profile uses `plotChart(..., kind: "area", gutter, minYSpan)`, with `gutter` = the longer of its top and bottom labels plus one space (e.g. `+42 m` gives 6). Labels use `elevation(v, units)`. The shared 9-column gutter would take more than a quarter of a 32-column panel. The colour is the elevation series colour from `SERIES_COLORS`, the same as the Overview's profile.

## Risks / Trade-offs

- **[Indices don't match the streams]** If streams were ever saved at a lower resolution, or Strava's indices were off, the highlight would be in the wrong place. → Streams are fetched at full resolution today. An index past the end of the stream gives the "can't be shown" note, not a wrong map.
- **[The panel narrows the chart and the table]** At 100 columns the bar window drops from about 44 bars to about 27, and ride names truncate sooner. → Both scroll and truncate already. The panel is dropped when fewer than 50 columns would be left.
- **[Short GPS gaps inside the segment]** Invalid samples break the line, as on the Map tab. → The markers still sit on the first and last valid samples of the range (falling back inward when `from` or `to` is invalid).
- **[The profile's effort has bad altitude]** The densest effort could still be a noisy one (a GPS-only device in a canyon). → It's one effort's real measurement, labelled relative to its start, so absolute offsets don't show. A smarter choice (agreement with other efforts) can come later without changing the spec's labels or scale.
- **[The profile's source changes during the backfill]** A newly fetched ride with denser data replaces the profile while the history is open. → Rare once the backfill is done, and the spec allows it ("when they give an effort with more samples per metre").
- **[Re-reading streams on every move]** j/k fires a slice per keypress. → It's three small reads, and the result is memoized on the effort ID, so the screen re-renders without re-reading.

## Migration Plan

None. No stored state, no schema change. Rollback is reverting the change.
