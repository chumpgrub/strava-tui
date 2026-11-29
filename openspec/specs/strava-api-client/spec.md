# strava-api-client Specification

## Purpose

Gives the rest of the app one way to talk to the Strava API: authenticated, typed requests with consistent error handling, and rate-limit tracking that stops background work from exhausting the athlete's quota.

## Requirements

### Requirement: Authenticated requests
The client SHALL send every request to `https://www.strava.com/api/v3` with a valid bearer access token, obtained through the automatic refresh behaviour in `strava-auth`. It SHALL support at least:
- fetching the authenticated athlete (`GET /athlete`)
- listing the athlete's activities (`GET /athlete/activities` with `before`, `after`, `page` and `per_page`)
- fetching an activity's detail with all of its segment efforts (`GET /activities/{id}` with `include_all_efforts=true`)
- fetching an activity's streams for a given set of stream types, keyed by type (`GET /activities/{id}/streams` with `keys` and `key_by_type=true`)
- fetching the athlete's heart-rate and power zones (`GET /athlete/zones`)

#### Scenario: Fetch athlete
- **WHEN** a signed-in caller requests the current athlete
- **THEN** the client returns the athlete's ID, first and last name, and measurement preference

#### Scenario: List activities page
- **WHEN** a caller lists activities with `per_page=200` and `page=1`
- **THEN** the client returns up to 200 activity summaries

#### Scenario: Fetch activity detail
- **WHEN** a caller requests the detail of activity 123
- **THEN** the client sends `GET /activities/123?include_all_efforts=true` and returns the detail, including its segment efforts and laps

#### Scenario: Fetch streams
- **WHEN** a caller requests the heartrate, watts and time streams of activity 123
- **THEN** the client returns each stream's values keyed by stream type, and omits types Strava did not return

#### Scenario: Fetch zones
- **WHEN** a caller requests the athlete's zones
- **THEN** the client returns the heart-rate zones, and the power zones when Strava provides them

### Requirement: Typed failures
The client SHALL turn failures into distinct error kinds that callers can tell apart: `not_signed_in` (no tokens, or refresh rejected), `unauthorized` (HTTP 401 after a refresh attempt), `forbidden` (HTTP 403, e.g. missing scope), `not_found` (HTTP 404), `rate_limited` (HTTP 429), `server_error` (HTTP 5xx), and `network` (no response, DNS failure, timeout). Every request SHALL time out after 30 seconds.

#### Scenario: 401 triggers one retry
- **WHEN** a request returns HTTP 401 even though the token was not near expiry
- **THEN** the client refreshes the token once and retries; if the retry also returns 401, it fails with `unauthorized`

#### Scenario: Offline
- **WHEN** the network is unavailable
- **THEN** the request fails with kind `network`, not an unhandled exception

#### Scenario: Server error retry
- **WHEN** an idempotent GET returns HTTP 502
- **THEN** the client retries up to 2 more times with backoff, then fails with `server_error`

### Requirement: Rate-limit tracking
After every response from Strava, the client SHALL parse the `X-RateLimit-Limit`/`X-RateLimit-Usage` headers, and the `X-ReadRateLimit-Limit`/`X-ReadRateLimit-Usage` headers when present. Each header holds the 15-minute and daily values. The client SHALL keep the latest snapshot with its timestamp, persist it to the local store, and reload it on startup. A snapshot SHALL be treated as reset once its 15-minute window (aligned to :00, :15, :30, :45) or its UTC day has passed.

#### Scenario: Headers parsed
- **WHEN** a response carries `X-ReadRateLimit-Limit: 100,1000` and `X-ReadRateLimit-Usage: 37,412`
- **THEN** the current snapshot reports 37 of 100 for 15 minutes and 412 of 1000 for the day

#### Scenario: Snapshot survives restart
- **WHEN** the app records usage 90/100, exits, and restarts within the same 15-minute window
- **THEN** the reloaded snapshot reports 90/100 before any new request is made

#### Scenario: Window rollover
- **WHEN** a snapshot was recorded at 10:14 and the time is now 10:16
- **THEN** the 15-minute usage is reported as 0, and daily usage is unchanged

### Requirement: Priority-aware budgeting
Each request SHALL carry a priority, either `interactive` (user-initiated) or `background`. When the latest snapshot shows usage at or above 80% of either the 15-minute or daily read limit, the client SHALL refuse `background` requests with error kind `budget_exhausted` and SHALL still send `interactive` requests. When Strava returns HTTP 429, all requests SHALL fail with `rate_limited` until the current window resets, and the error SHALL include when that will be.

#### Scenario: Background request held back
- **WHEN** the 15-minute read usage is 82/100 and a background request is made
- **THEN** no HTTP request is sent and the call fails with `budget_exhausted`

#### Scenario: Interactive request allowed near limit
- **WHEN** the 15-minute read usage is 82/100 and an interactive request is made
- **THEN** the request is sent

#### Scenario: 429 handling
- **WHEN** Strava responds with HTTP 429 at 10:07
- **THEN** that call and any further call before 10:15 fail with `rate_limited` and a reset time of 10:15, without sending HTTP requests

### Requirement: Usage observable by the UI
The client SHALL let subscribers find out whenever the rate-limit snapshot changes, so the UI can display current usage.

#### Scenario: Subscriber notified
- **WHEN** a UI component subscribes and a response updates usage
- **THEN** the subscriber receives the new snapshot
