## ADDED Requirements

### Requirement: Background stream backfill
After the background prefetch of recent rides finishes in the TUI, the system SHALL fetch the streams, without the detail, of every cached ride that lacks them, newest first, one ride at a time, with `background` priority. A ride whose streams Strava doesn't have (HTTP 404, as for manual activities) SHALL be recorded as having empty streams, so it isn't requested again. When a request is refused with `budget_exhausted` or fails with `rate_limited`, the backfill SHALL stop and SHALL resume automatically once the rate-limit window that ran out resets, without user action. When a request fails because the app is offline or not signed in, the backfill SHALL stop and resume after the next successful sync. Other failures SHALL skip that ride for the rest of the session and continue with the next. Streams fetched by the backfill SHALL be saved as if the ride had been opened, so the ride screen doesn't fetch them again. Backfill failures SHALL NOT be shown as sync errors. At most one backfill SHALL run at a time, and opening a ride SHALL fetch that ride's data with `interactive` priority while the backfill runs. The `strava-tui sync` command SHALL NOT backfill streams.

#### Scenario: Backfill after prefetch
- **WHEN** a TUI sync completes, the 20 most recent rides are already cached in full, and 300 older rides lack streams
- **THEN** streams are fetched for those 300 rides, newest first, with background priority and without fetching their detail

#### Scenario: Paused near the limit
- **WHEN** the backfill is running and the daily read usage reaches 80 %
- **THEN** no further backfill requests are sent until the daily window resets, after which the backfill continues from the newest ride still lacking streams

#### Scenario: Manual activity
- **WHEN** the backfill requests streams for a manual activity and Strava answers 404
- **THEN** the ride is recorded as having no streams and is not requested again

#### Scenario: Opening a ride during the backfill
- **WHEN** the backfill is running and the user opens a ride that lacks detail
- **THEN** that ride's detail and streams are fetched with interactive priority

#### Scenario: Sync command
- **WHEN** the user runs `strava-tui sync`
- **THEN** no streams are backfilled
