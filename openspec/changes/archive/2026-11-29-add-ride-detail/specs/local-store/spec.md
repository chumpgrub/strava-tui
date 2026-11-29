## ADDED Requirements

### Requirement: Cached ride detail
The schema SHALL persist, per ride:
- the **detail**: the raw JSON response of the activity detail request, and when it was fetched
- the **streams**: each stream type's values, compressed, and when the streams were fetched (recorded even when Strava returned no streams)
- the **segment efforts**: effort ID, segment ID and name, start and end stream indexes, distance, elapsed and moving time, average heart rate and power, PR rank, KOM rank, and the raw JSON
- the **laps**: lap index, distance, elapsed and moving time, average speed, elevation gain, average heart rate and power, and the raw JSON

Saving a ride's detail SHALL replace its previously cached segment efforts and laps in one atomic operation. Saving its streams SHALL replace its previously cached streams. Streams read back SHALL equal the values that were saved. When the database is upgraded, existing rides SHALL be kept, with no detail or streams cached.

#### Scenario: Detail replaced
- **WHEN** a ride's detail is saved with 12 segment efforts, then saved again with 14
- **THEN** exactly 14 efforts are cached for that ride

#### Scenario: Streams round-trip
- **WHEN** a ride's heartrate and watts streams are saved and read back
- **THEN** the values read back equal the ones saved

#### Scenario: No streams recorded
- **WHEN** a ride's streams are saved as an empty set
- **THEN** the ride reports its streams as fetched, with no stream types

#### Scenario: Upgrade keeps rides
- **WHEN** a database at schema version 2 with 800 cached rides is upgraded
- **THEN** all 800 rides remain, none has cached detail, and the feed shows them unchanged

### Requirement: Detail removed with the ride
When a ride is removed from the cache, by ID or by window reconciliation, its cached detail, streams, segment efforts and laps SHALL be removed with it in the same operation.

#### Scenario: Deleted ride cleans up
- **WHEN** a ride with cached detail, streams, 10 segment efforts and 3 laps is removed
- **THEN** none of its detail, streams, efforts or laps remain in the store

### Requirement: Cached athlete zones
The store SHALL persist the athlete's heart-rate and power zones as returned by Strava, and when they were fetched. Saving zones SHALL replace any zones cached before.

#### Scenario: Zones available offline
- **WHEN** zones were saved during an earlier session and the app starts offline
- **THEN** the store returns those zones

### Requirement: Rides lacking detail
The store SHALL return the IDs, newest first, of those rides among the N most recent cached rides that have no cached detail or no cached streams.

#### Scenario: Recent rides lacking detail
- **WHEN** the 3 most recent rides are A (detail and streams cached), B (detail only) and C (nothing cached), and the rides lacking detail among the 3 most recent are requested
- **THEN** the store returns B and C, in that order

#### Scenario: Older rides not included
- **WHEN** the 2 most recent rides both have detail and streams cached, and the third does not
- **THEN** a request for rides lacking detail among the 2 most recent returns nothing
