## Context

See proposal.md for why.

The parts of the current code this design builds on:
- **Efforts:** `segment_efforts` rows are written by `Repo.saveActivityDetail` and are already indexed on `(segment_id, start_date_local)`. `CachedEffort` carries the segment ID, elapsed time, HR, watts, PR and KOM rank and the local start date.
- **Fetching:** `DetailService.load(id, opts)` fetches what a ride lacks, with a `streamsOnly` option. `backfillStreams()` walks `ridesLackingStreams` in batches, pausing at the budget (`scheduleResume`) and stopping when offline or signed out. `subscribe(listener)` notifies per ride whenever its status changes, which includes after a save.
- **Screens:** `SignedInShell` renders only the top of the screen stack. A screen pushed over the ride screen would therefore unmount `RideDetail` and lose its tab, cursor and table state.
- **Charts:** `plotChart` draws line series against an arbitrary x range. The Fitness screen already plots against day numbers with `dateTicks` and an `axisRow` cursor marker, and coalesces live updates to 250 ms.

## Goals / Non-Goals

**Goals:**
- The history is a pure function of the cache (`buildSegmentHistory`), tested without Ink.
- No new fetch path for the history: completeness comes only from the backfill.
- No schema migration.

**Non-Goals:**
- Any change to how the stream backfill orders or budgets its own work.
- Speeding up the detail backfill beyond one request per ride at a time.

## Decisions

### The history is a view inside the Segments tab, not a screen

`RideDetail` holds `history: { segmentId; effortId } | null`. While it's set, the Segments tab renders `<SegmentHistory>` instead of the table. `Esc` clears it before falling through to `onBack`, and any tab switch clears it. The Segments table's selection lives in `sel.segments`, which isn't touched, so the table comes back as it was.

*Alternative:* push a `{ kind: "segment", id }` screen onto the stack. Rejected: only the top screen renders, so returning would reopen the ride on Overview. Keeping the ride's state across a push would mean lifting all of `RideDetail`'s state into the shell, which is a much bigger change.

### Data: one query, shaped by a pure module

`Repo.segmentEfforts(segmentId)` joins `segment_efforts` with `activities` for the ride's name, sport type and trainer flag. It orders by `start_date_local DESC, activity_id DESC, effort_index DESC`, which uses the existing index.

`src/screens/RideDetail/historyData.ts` turns those rows into what the view draws:
- the rows, newest first
- the fastest effort (lowest `elapsedTimeS`; ties go to the earliest)
- chart series in date order, using `dayNumber(parseLocalDate(...))` plus a fraction of the day from the local time, so two efforts on one day don't share an x value
- the header values (name, distance, grade), taken from the current ride's effort

Indoor power uses `isIndoor` per row, as on the Segments tab.

`Repo.detailProgress()` returns `{ fetched, total }`, in the same shape as `streamsProgress()`, for the coverage note.

### Live updates

`SegmentHistory` subscribes to `detail.subscribe` and bumps a version number on any notification, coalesced to 250 ms like the Fitness screen (`COALESCE_MS`). It re-runs the query and `detailProgress()` on each version. One indexed query per quarter second at most is cheap.

The selection is stored as the effort ID, not a row index, so added rows don't move it. The index is resolved on each render, which also keeps the table scrolled onto the selected effort.

*Alternative:* notify only for rides that gain an effort on this segment. Rejected: the listener only gets the ride ID, so the check would need its own query anyway.

### Chart and marker

The chart is one `plotChart` line series with `formatY = duration`, over the x range of the first to last effort, padded by a day on each side so single-day ranges still draw. Below it, an `axisRow` of `dateTicks` carries a `▲` at the selected effort's column, as the Fitness cursor does, so the marker doesn't depend on colour.

Height budget: header, summary and table header take 3 rows. The chart gets `min(8, available − 3 − 3)` rows plus its axis row, and is dropped when that is under 3, leaving at least three table rows.

### Detail backfill: a second phase of the same loop

`backfillStreams()` is renamed `backfill()`, with its call site in `services.ts` and the existing tests updated, and gets two phases:
1. Streams: `ridesLackingStreams`, `load(id, { streamsOnly: true })`, exactly as now.
2. When phase 1 finds nothing: `ridesLackingDetail`, `load(id, { detailOnly: true })`.

Both phases share the `tried`/`skipped` sets (keyed per phase), the resume timer, `stopped` and the single `backfilling` promise, so "one run at a time" and pause/resume hold across both. `detailOnly` sets `streams: false, refresh: false` in `needs`. A 404 already goes through `fetch` to `deleteRide` and `onRideRemoved`.

*Alternative:* fetch detail and streams together per ride in one pass. Rejected: it would halve how fast the Fitness screen's loads fill in, which the stream backfill was added for.

*Alternative:* a separate `backfillDetail()` started by the scheduler. Rejected: two loops would need their own coordination to keep to one request at a time and to share the resume timer.

### Keys

`RideDetail`'s `useInput` checks for the history first, when `tab === "Segments" && history`:
- `Esc` closes it
- `j`/`k`/`g`/`G` move the history selection
- everything else falls through to the normal handling, so number keys and Tab switch tabs, which closes the history

`Enter` on the Segments table with a selected effort opens it. `RIDE_KEYS` gains `["Enter", "segment history (Segments)"]`.

## Risks / Trade-offs

- **[Detail backfill is slow on long histories]** 1,000 rides at the budget's background share take several days to cover. → The coverage note says how incomplete the history is, and opening a ride still fetches its detail at once.
- **[Order of efforts within a day]** `start_date_local` on efforts is wall-clock time, as for rides, so sorting by it is right within one athlete's history even across timezones. → None needed.
- **[Recent-ride refresh vs. backfill]** `needs()` refreshes stale detail on recent rides. With `detailOnly` the backfill only targets rides with no detail, so it never triggers a refresh. → `ridesLackingDetail` filters on `detail_fetched_at IS NULL`.
- **[Segment renamed on Strava]** Each effort keeps the name it was saved with. → The header uses the current ride's effort, which is the most recently seen name in practice.

## Migration Plan

No migration. Existing caches start the detail phase after their stream backfill finishes. Rollback is reverting the change; detail fetched in the meantime stays cached and is used by the ride screen as before.
