## Why

The Segments tab shows how a ride went on each segment, but not how that compares with every other time the athlete rode it. Whether they're getting faster on their local climb is one of the main reasons to look at segments. PLAN.md calls for `Enter` on the Segments tab to open segment history ("all my efforts on that segment, plotted over time"), and it's one of the two polish items in milestone 7 still to do.

The efforts are already in the local cache, indexed by segment. But they're only there for rides whose detail has been fetched: rides the athlete opened, plus the 20 most recent. The background backfill fetches streams, not detail. A history built only from the cache would therefore miss most older efforts, so this change also extends the backfill to fetch detail for older rides, within the rate-limit budget.

## What Changes

- **Segment history view:** `Enter` on a row of the Segments tab replaces the table with that segment's history. It shows:
  - a header with the segment's name, distance and average grade
  - a chart of elapsed time per effort over date, with the selected effort marked
  - a table of every cached effort on the segment, newest first: date, ride name, elapsed time, average HR, average power (indoor rides only), and the PR/KOM badge, with the fastest effort marked
  - a coverage line: how many efforts were found, and how many cached rides still have no detail, so the history may be incomplete

  `j`/`k` move the selection in the table, and `Esc` returns to the Segments table with its selection kept. The current ride's effort is selected when the history opens.
- **Detail backfill:** after the stream backfill has nothing left to fetch, the TUI fetches the detail (and with it the segment efforts) of every older cached ride that lacks it, newest first, one ride at a time with background priority. It pauses and resumes at the rate-limit budget the same way the stream backfill does. The `strava-tui sync` command doesn't do it.
- **Live updates:** an open history re-reads the cache as the backfill saves more rides, so new efforts appear without reopening it.
- **Store queries:** every cached effort on a segment with its ride's name and type, the rides lacking detail (all of them, not just the recent ones), and how many rides have detail cached out of how many.

Out of scope:
- fetching from Strava's `/segment_efforts` endpoint (it needs a Strava subscription and costs requests per segment viewed)
- opening another ride from the history table
- other athletes' efforts or leaderboards
- segment history for segments the athlete reached from somewhere other than a ride's Segments tab

## Capabilities

### New Capabilities
- `segment-history`: the segment history view: what it shows (header, chart, effort table, fastest and current effort, coverage), where its data comes from (the local cache only), its keys, live updates as the backfill adds rides, and its missing-data states.

### Modified Capabilities
- `ride-detail`: "Tabs and keys" adds `Enter` on the Segments tab and makes `Esc` close the history first; "Segments tab" says `Enter` opens the selected segment's history.
- `ride-sync`: adds "Background detail backfill", run after the stream backfill with the same budget, pause and resume rules.
- `local-store`: adds queries for a segment's efforts across rides, the rides lacking detail, and detail coverage.

## Impact

- **Code:**
  - `src/db/repo.ts`: new queries `segmentEfforts(segmentId)`, `ridesLackingDetail(n)` and `detailProgress()`; no migration, since `segment_efforts_segment` already indexes `(segment_id, start_date_local)`.
  - `src/sync/detail.ts`: the backfill gets a detail phase, and `load` gets a `detailOnly` option.
  - New `src/screens/RideDetail/SegmentHistory.tsx`, with pure data shaping in a sibling module.
  - `RideDetail.tsx` and `Segments.tsx` get the `Enter`/`Esc` handling and the height budget.
- **API usage:** about one extra request per older ride, once, in the background and within the existing budget. Opening the history sends no request.
- **Dependencies:** none.
