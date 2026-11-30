## ADDED Requirements

### Requirement: Background detail backfill
When the background stream backfill in the TUI has no rides left to fetch, the system SHALL fetch the detail (with its segment efforts and laps), without the streams, of every cached ride that has no cached detail, newest first, one ride at a time, with `background` priority. It SHALL follow the same rules as the stream backfill:
- when a request is refused with `budget_exhausted` or fails with `rate_limited`, it SHALL stop and SHALL resume automatically once the rate-limit window that ran out resets
- when a request fails because the app is offline or not signed in, it SHALL stop and resume after the next successful sync
- other failures SHALL skip that ride for the rest of the session
- a ride Strava answers 404 for SHALL be removed, as when the ride is opened

Detail fetched by the backfill SHALL be saved as if the ride had been opened. Backfill failures SHALL NOT be shown as sync errors. The stream and detail backfills together SHALL run at most one request at a time, and opening a ride SHALL fetch that ride's data with `interactive` priority while they run. The `strava-tui sync` command SHALL NOT backfill detail.

#### Scenario: Detail after streams
- **WHEN** a TUI sync completes, every cached ride has its streams, and 300 older rides have no detail
- **THEN** detail is fetched for those 300 rides, newest first, with background priority and without fetching their streams

#### Scenario: Streams first
- **WHEN** 50 rides lack streams and 300 lack detail
- **THEN** no detail is fetched by the backfill until all 50 rides have their streams

#### Scenario: Paused near the limit
- **WHEN** the detail backfill is running and the daily read usage reaches 80 %
- **THEN** no further backfill requests are sent until the daily window resets, after which the backfill continues from the newest ride still lacking detail

#### Scenario: Deleted on Strava
- **WHEN** the detail backfill requests a ride that Strava answers 404 for
- **THEN** the ride is removed from the cache and the feed, and the backfill continues with the next ride

#### Scenario: Sync command
- **WHEN** the user runs `strava-tui sync`
- **THEN** no detail is backfilled
