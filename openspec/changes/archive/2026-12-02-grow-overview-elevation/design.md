## Context

`overviewLayout` (pure, in `overviewLayout.ts`) sizes the Overview. It first sizes the left column (tiles and Details, `leftRowsAt`), with the route beside it as tall as the left column. Then it hands the rest of the height, top-down, to the elevation profile (5 rows, down to 3), Highlights, then Notes. Each region only gets rows while the ones before it are whole. It tries framed first and falls back to bare. `Overview.tsx` draws exactly what the layout returns.

Two things here change the left column or the leftover rows, and both must only happen when there's room (see proposal.md). Today at 24 rows an outdoor ride with a zone strip fills its 15-row tab exactly.

## Goals / Non-Goals

**Goals:**
- One pure function still decides everything, so the shrink order in the spec can be unit-tested without rendering.
- The shrink order from the delta spec: extra profile rows, then the blank line above the zone strip, then the existing steps.

**Non-Goals:**
- Growing any region other than the elevation profile (Route, Details, Highlights, Notes).
- Changing the profile's drawing (labels, scaling). `ElevationProfile` already takes `rows`.
- A blank line in the bare (no-frame) layout. The bare layout only happens when the tab is too short to frame Ride and Details, so the blank line could never fit there.

## Decisions

**1. Try with the blank line first, and keep it only if everything below is whole.**
`attempt` gains a `stripGap` flag that adds 1 to `detailsExtra` when there's a zone strip. `overviewLayout` tries framed with the gap. If that result has the profile below 5 rows, or Highlights or Notes cut or missing when they have content, it tries framed without the gap. Then it falls back to bare, as today. The layout result gains `stripGap: boolean` for `Overview.tsx`.
- *Alternative: compute the spare rows up front and decide the gap arithmetically.* The route's height depends on the left column, and the left column's height depends on the gap, so the arithmetic duplicates `attempt`. Re-running `attempt` (cheap, pure) keeps one source of truth.
- "Whole" reuses the condition `attempt` already tracks (`whole`). It just needs to be returned or recomputed, not reinvented.

**2. Growth happens after Notes, in the same pass.**
At the end of `attempt`, if `whole` is still true and a profile is shown, `elevationRows += min(rest, PROFILE_MAX_ROWS − elevationRows)`, with `PROFILE_MAX_ROWS = 12`. Because growth only takes rows nobody else wanted, the shrink order falls out naturally. As the height drops, the spare rows disappear first, so the profile shrinks back to 5. Then the gap attempt stops being whole and the no-gap attempt wins. Then the existing steps follow.

**3. The blank line is drawn as a top margin on the zone strip.**
In `Overview.tsx`, `<Box marginTop={layout.stripGap ? 1 : 0}>` around `ZoneStrip`, so it also separates the strip from the FTP note when that's shown. The constant lives next to `ZONE_STRIP_ROWS`.

## Risks / Trade-offs

- [Render tests that size the terminal from "left 10 + …" arithmetic shift by a row] → Recheck each short-terminal test in `rideDetail.test.tsx` against the new order rather than bumping numbers blindly. Each should still describe the step it's named after.
- [`overviewLayout.test.ts`'s base fixture says 120×40 but uses height 31, stale since the tab spacing change] → Correct it to 30 while updating its expected values, so the comments stay true.
- [A 12-row profile on a short ride is mostly flat] → Accepted. The profile already scales to its own altitude range, and 12 rows was the agreed cap.
