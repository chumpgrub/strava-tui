## MODIFIED Requirements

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
