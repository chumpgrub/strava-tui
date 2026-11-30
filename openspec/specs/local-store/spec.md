# local-store Specification

## Purpose

Provides the on-disk cache that lets strava-tui work offline and stay within Strava's rate limits: a single local database with versioned schema migrations, holding the athlete, ride summaries, sync state and API usage.

## Requirements

### Requirement: Database location and creation
The system SHALL keep a single SQLite database file named `strava.db` in the data directory, creating it on first use. It SHALL enable write-ahead logging and foreign keys.

#### Scenario: First run
- **WHEN** no database exists and the app starts
- **THEN** `strava.db` is created in the data directory with the current schema

### Requirement: Versioned migrations
The schema SHALL be managed by ordered, numbered migrations. On every startup, the system SHALL apply pending migrations in order, each one atomically, and record the applied version. If the database's schema version is newer than the app knows about, the system SHALL refuse to start and say so, rather than modify the database.

#### Scenario: Upgrade applies pending migrations
- **WHEN** the database is at version 1 and the app ships migrations 1–3
- **THEN** migrations 2 and 3 run in order and the recorded version becomes 3

#### Scenario: Failed migration rolls back
- **WHEN** migration 2 fails partway through
- **THEN** none of migration 2's changes persist, the version stays 1, and the app exits non-zero with the migration number in the message

#### Scenario: Database from a newer version
- **WHEN** the database records version 5 and the app only knows migrations up to 3
- **THEN** the app exits non-zero explaining the database was created by a newer strava-tui

### Requirement: Initial cached data
The schema SHALL persist:
- the **athlete**: ID, name, measurement preference, FTP if present, the raw JSON response, and when it was fetched
- **activity summaries**: Strava activity ID (primary key), sport type, name, start time (UTC and local), distance, moving and elapsed time, elevation gain, average and max speed, average and max heart rate, average and weighted average watts, the trainer flag, gear ID, summary polyline, PR count, relative effort (Strava's `suffer_score`), the raw JSON response, and when it was fetched
- **bikes**: gear ID (primary key), name, retired flag, and when they were fetched
- **sync state**: arbitrary key/value entries with update timestamps
- **API usage**: the latest rate-limit snapshot

Writing an activity that already exists SHALL update it in place (upsert), not create a duplicate. Each save SHALL report whether the ride was new, updated, or skipped. When the database is upgraded, rides cached before PR count and relative effort were stored SHALL have those values filled in from their stored raw JSON.

#### Scenario: Upsert activity
- **WHEN** an activity summary with ID 123 is saved twice with different names
- **THEN** exactly one activity with ID 123 exists, it has the second name, and the first save reports "new" while the second reports "updated"

#### Scenario: Raw JSON retained
- **WHEN** an activity summary is saved
- **THEN** the full original API payload can be read back unchanged

#### Scenario: Upgrade fills new fields
- **WHEN** a database at the previous schema version holds a ride whose raw JSON has `pr_count: 3` and `suffer_score: 41`
- **THEN** after the upgrade, that ride's PR count is 3 and its relative effort is 41

#### Scenario: Bikes replaced
- **WHEN** the cached bikes are B1 and B2, and the list is saved again as B1 (renamed) and B3
- **THEN** the cache holds B1 with its new name, and B3; B2 is removed

### Requirement: Rides-only storage
The store SHALL accept only activities whose sport type is one of `Ride`, `VirtualRide`, `GravelRide`, `MountainBikeRide`, `EBikeRide`, `EMountainBikeRide` or `Velomobile`. Saving any other sport type SHALL be silently skipped and reported to the caller as skipped.

#### Scenario: Run is skipped
- **WHEN** a caller saves an activity with sport type `Run`
- **THEN** nothing is written, and the call reports it as skipped

#### Scenario: Virtual ride accepted
- **WHEN** a caller saves an activity with sport type `VirtualRide` and `trainer: true`
- **THEN** it is stored, with the trainer flag set

### Requirement: Ride removal
The store SHALL allow cached rides to be removed by ID. It SHALL also allow every ride whose start time falls in a given range, other than a given set of IDs, to be removed in one atomic operation, and SHALL report how many rides were removed.

#### Scenario: Reconcile a window
- **WHEN** rides 1, 2 and 3 started inside a window, and removal is requested for that window, keeping IDs 1 and 3
- **THEN** ride 2 is removed, rides outside the window are untouched, and the call reports 1 removed

### Requirement: Feed queries
The store SHALL return the summary fields the feed needs for all cached rides, ordered newest first by start time. It SHALL also return the time of the most recent cached ride's start, or nothing when no rides are cached. Listing 10,000 cached rides SHALL take under 200 ms on a typical laptop.

#### Scenario: Ordered listing
- **WHEN** rides from 1 Nov, 20 Nov and 5 Nov are cached
- **THEN** the listing returns them in the order 20 Nov, 5 Nov, 1 Nov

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

### Requirement: Cached ride load
The store SHALL persist, per ride, its computed load (or that it has none), the method used, whether it is low confidence, and the inputs it was computed from: the effective FTP, the effective LTHR, and when the ride's streams were fetched. A cached load SHALL be used only while all of its inputs are unchanged; when any of them differs, the load SHALL be recomputed and saved again. A ride's cached load SHALL be removed with the ride. When the database is upgraded, existing rides SHALL be kept, with no loads cached.

#### Scenario: Load reused
- **WHEN** a ride's load was computed with an FTP of 250 W and an LTHR of 170 bpm, and neither has changed nor have its streams
- **THEN** the cached load is used without reading the ride's streams

#### Scenario: FTP change invalidates power loads
- **WHEN** the effective FTP changes from 250 W to 260 W
- **THEN** the loads of rides computed with 250 W are recomputed with 260 W

#### Scenario: Streams arrive
- **WHEN** a ride whose load was estimated has its streams cached
- **THEN** its load is recomputed from the streams

#### Scenario: Removed with the ride
- **WHEN** a ride with a cached load is removed from the store
- **THEN** its cached load is removed too

### Requirement: Rides lacking streams
The store SHALL return the IDs, newest first, of all cached rides whose streams have not been fetched, up to a given number. A ride whose streams were fetched and came back empty SHALL NOT be returned.

#### Scenario: Rides lacking streams
- **WHEN** the store holds rides A (newest, streams cached), B (streams fetched and empty) and C (oldest, streams not fetched)
- **THEN** a request for rides lacking streams returns only C

#### Scenario: Limited
- **WHEN** 500 rides lack streams and up to 50 are requested
- **THEN** the 50 newest of them are returned

### Requirement: Efforts on a segment
The store SHALL return every cached segment effort on a given segment, across all cached rides, newest first by the effort's local start time, then by the ride and the effort's position in it. Each effort SHALL come with its ride's ID, name, sport type and trainer flag. Efforts of rides that have been removed SHALL NOT be returned.

#### Scenario: Efforts across rides
- **WHEN** rides A (20 November), B (1 September) and C (3 June) each have an effort on segment 77, and B has a second effort on it later in the ride
- **THEN** the store returns A's effort, B's second effort, B's first effort, then C's effort, each with its ride's name and type

#### Scenario: Other segments left out
- **WHEN** a ride has efforts on segments 77 and 78
- **THEN** the efforts on segment 77 don't include the one on segment 78

### Requirement: Rides without detail
The store SHALL return the IDs, newest first, of all cached rides whose detail has not been fetched, up to a given number, and SHALL report how many cached rides have their detail cached out of how many in total.

#### Scenario: Rides without detail
- **WHEN** the store holds rides A (newest, detail cached), B (streams only) and C (oldest, nothing cached)
- **THEN** a request for rides without detail returns B, then C, and the detail coverage is 1 of 3

#### Scenario: Limited
- **WHEN** 500 rides have no detail and up to 50 are requested
- **THEN** the 50 newest of them are returned
