## ADDED Requirements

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
