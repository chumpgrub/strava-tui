## ADDED Requirements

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
