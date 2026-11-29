## ADDED Requirements

### Requirement: Lazy ride detail fetch
When a ride is opened and its detail or streams are not cached, the system SHALL fetch the ride's detail (including all segment efforts) and its streams (time, distance, latlng, altitude, heartrate, watts, cadence, velocity_smooth and grade_smooth) with `interactive` priority, and SHALL cache them before they are shown. When Strava has no streams for a ride, the system SHALL record that the streams were fetched, so they are not requested again. At most one fetch per ride SHALL be in flight at a time; opening a ride that is already being fetched SHALL wait for that fetch rather than start another. When the detail request fails with not found, the ride SHALL be removed from the cache.

#### Scenario: First open costs two requests
- **WHEN** a ride with no cached detail is opened
- **THEN** exactly one detail request and one streams request are sent, both with interactive priority

#### Scenario: Second open is free
- **WHEN** a ride whose detail and streams were cached yesterday, and which started more than 7 days ago, is opened
- **THEN** no request is sent for it

#### Scenario: Manual activity without streams
- **WHEN** a ride entered manually on Strava has no streams
- **THEN** the empty result is cached, and reopening the ride sends no streams request

#### Scenario: Open during prefetch
- **WHEN** the background prefetch is fetching ride 42 and the user opens ride 42
- **THEN** no second request is sent, and the screen shows the detail once the prefetch's request completes

### Requirement: Ride detail refresh
Cached detail for a ride that started within the last 7 days SHALL be refetched in the background when the ride is opened and the cached detail is more than 1 hour old, so late segment matching and edits are picked up. The cached detail SHALL stay visible until the refreshed detail replaces it. Pressing `r` in the ride detail screen SHALL refetch that ride's detail and streams with `interactive` priority regardless of age. A failed refresh SHALL keep the cached detail.

#### Scenario: Recent ride refreshed
- **WHEN** a ride from yesterday was cached 3 hours ago and is opened
- **THEN** the cached detail is shown at once and a refetch is sent

#### Scenario: Old ride not refreshed
- **WHEN** a ride from last month was cached 3 hours ago and is opened
- **THEN** no request is sent

#### Scenario: Refresh fails offline
- **WHEN** a refresh is attempted and the network is unavailable
- **THEN** the cached detail stays on screen

### Requirement: Background prefetch of recent rides
After each sync in the TUI completes successfully, the system SHALL fetch the detail and streams of the 20 most recent cached rides that lack them, newest first, one ride at a time, with `background` priority. When a request is refused with `budget_exhausted` or fails with `rate_limited`, the prefetch SHALL stop and SHALL resume after the next successful sync. Prefetch failures SHALL NOT be shown as sync errors. The `strava-tui sync` command SHALL NOT prefetch.

#### Scenario: Prefetch after sync
- **WHEN** a TUI sync completes and 5 of the 20 most recent rides have no cached detail
- **THEN** detail and streams are fetched for those 5 rides with background priority

#### Scenario: Prefetch stops near the limit
- **WHEN** the prefetch is running and the 15-minute read usage reaches 80%
- **THEN** no further prefetch requests are sent until after the next successful sync

### Requirement: Athlete zones refresh
Whenever the TUI refreshes the athlete from Strava, the system SHALL also fetch the athlete's heart-rate and power zones and cache them. When the fetch fails, the cached zones SHALL continue to be used.

#### Scenario: Zones cached
- **WHEN** the TUI launches online
- **THEN** the athlete's zones are fetched and saved, and are available offline on the next launch
