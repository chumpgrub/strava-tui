## Context

See proposal.md for motivation and `specs/ride-detail/spec.md` for the behaviour. The pieces already exist: `Frame` (titled rounded border, `FRAME = 2`, with `bare` keeping the same element tree), `Tiles` (value-over-label strip with `tileWidths`), `StatGrid`, `ZoneBars`, `BrailleView`, `drawRoute` and `plotChart`. The feed lays out its frames with pure functions in `src/feed/layout.ts` that are unit-tested apart from rendering; segment history does the same with `historyLayout`/`panelLayout`.

`RideDetail` passes each tab `width = columns − 2` and `height = rows − CHROME_ROWS (9)`. The Charts and Map cursor step is computed in `RideDetail`'s key handler from `width − GUTTER`.

## Goals / Non-Goals

**Goals:**
- One layout function for the Overview that turns (width, height, screen columns, which regions have content) into region sizes, tested without Ink.
- Every tab frames its body with the existing `Frame`; no new border style.

**Non-Goals:**
- Framing the header or tab bar.
- Changing loading/error states: spinners and failure reasons stay unframed, as today.
- New fetches or cached fields. Everything shown comes from the summary, detail, streams and zones already cached.

## Decisions

**Overview layout is a pure function, `overviewLayout`.** Input: inner width, height, screen columns, tile count, Details stat count, whether there is a zone strip, an FTP note, a route, an elevation profile, the number of highlight rows and the wrapped description's line count. Output: `framed`, left column width, route frame size (or none), elevation rows (0, 3–5), highlight rows, notes rows. It allocates in the spec's priority order: tiles + Details (fixed), then elevation (5, shrinking to 3, then 0), then highlights, then notes; and when tiles + Details framed exceed the height, it returns `framed: false` with the same order applied to unframed costs. Like `feedLayout`, this keeps the step logic testable and the component thin. Alternative considered: letting Ink overflow and clipping. Rejected: Ink doesn't clip and frames would be cut off.

**Description wrapping is measured, not guessed.** A small `wrapLines(text, width)` (word wrap, hard-break long words) gives the line count for the layout and the lines to render, so the Notes frame can cut off with `…` exactly at its last row.

**Tiles take a `muted` flag.** `Tile` gains an optional `muted` (rendered dimmed, for `—`/`…`), and `Tiles` gains an optional `bare` passed to its `Frame`. The feed's tiles are unaffected.

**Zone strip is a new `ZoneStrip` component.** It reuses `timeInZones`/`hrZones` and splits the inner width proportionally (largest-remainder rounding so segments sum to the width; any zone with time gets at least one cell). Zone colours are a five-step ramp added to `render/palette.ts` (grey → blue → green → orange → red, matching Strava's zone colours in spirit); the label row carries the numbers, so colour isn't the only cue.

**Route frame height follows the left column.** The route frame is `min(42, floor(columns / 3))` wide, and its inner rows = left column height − FRAME, where the left column height is tiles (2 + FRAME) + Details rows (+ FRAME). It's drawn with `drawRoute` at inner size, as `SmallMap` does now.

**Highlights reuse the Segments `badge()`.** Rows come from `data.efforts` filtered to a badge; the table is a simple three-column row (badge 9, name flex, time 8), not a `DataTable`, since there's no selection.

**Charts plot at `width − FRAME` in both layouts.** `chartLayout` gains a `framed` mode: each chart costs rows + FRAME (title in the border) instead of rows + 1. The component tries framed first, then falls back to the current unframed layout. Keeping the plot width the same in both modes means `RideDetail`'s cursor step (`width − FRAME − GUTTER`) doesn't depend on which layout won, and the Map tab's step stays the same as the Charts tab's. The x-axis row gets a one-column left pad when framed so ticks line up under the plots.

**Map is framed; zoom moves to the title.** `mapSize` takes the inner size (width − FRAME, height − FRAME − 2 lines). `RideDetail` uses the same `mapSize` for pan/clamp, so it stays consistent. The legend drops the zoom.

**Tables: counts move into titles.** Segments: `SEGMENT_OVERHEAD` becomes FRAME + table header (3); the count line goes. Laps: the view-name line goes into the title, so `LAPS_OVERHEAD` becomes FRAME + header. Both tabs already receive `width − 2`, which now becomes the frame's outer width, so the table gets `width − 2 − FRAME` inside.

**Zones side by side at ≥ 100 screen columns** when both sections are present, each `floor((width − 1) / 2)` wide. Stacked frames cost 4 rows more than the sections alone, so when they exceed the tab's height (an indoor ride at 80×24: 5 + 7 zone rows + 4 border rows > 15), the tab falls back to the unframed sections, as Charts does.

**PR counts match across tabs.** Highlights and Segments both count a PR as a PR rank of 1, as Strava does; 2nd and 3rd still earn a highlight row and a badge, but not a PR in the title.

## Risks / Trade-offs

- [Frames cost 2 rows each; short terminals lose Overview content sooner] → the stepped layout drops Notes/Highlights/Elevation first and finally goes bare rather than cutting off.
- [Charts shown framed vs unframed can flip on resize] → acceptable; the cursor sample is preserved and the plot width is identical in both modes.
- [Text-matching tests break] → update `rideDetail`, `chartsTab`, `mapTab` and segment-history tests for new titles; add layout unit tests.

## Migration Plan

UI-only; no data migration. Rollback is reverting the change.
