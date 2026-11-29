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
The initial schema SHALL persist:
- the **athlete**: ID, name, measurement preference, FTP if present, the raw JSON response, and when it was fetched
- **activity summaries**: Strava activity ID (primary key), sport type, name, start time (UTC and local), distance, moving and elapsed time, elevation gain, average and max speed, average and max heart rate, average and weighted average watts, the trainer flag, gear ID, summary polyline, the raw JSON response, and when it was fetched
- **sync state**: arbitrary key/value entries with update timestamps
- **API usage**: the latest rate-limit snapshot

Writing an activity that already exists SHALL update it in place (upsert), not create a duplicate.

#### Scenario: Upsert activity
- **WHEN** an activity summary with ID 123 is saved twice with different names
- **THEN** exactly one activity with ID 123 exists, and it has the second name

#### Scenario: Raw JSON retained
- **WHEN** an activity summary is saved
- **THEN** the full original API payload can be read back unchanged

### Requirement: Rides-only storage
The store SHALL accept only activities whose sport type is one of `Ride`, `VirtualRide`, `GravelRide`, `MountainBikeRide`, `EBikeRide`, `EMountainBikeRide` or `Velomobile`. Saving any other sport type SHALL be silently skipped and reported to the caller as skipped.

#### Scenario: Run is skipped
- **WHEN** a caller saves an activity with sport type `Run`
- **THEN** nothing is written, and the call reports it as skipped

#### Scenario: Virtual ride accepted
- **WHEN** a caller saves an activity with sport type `VirtualRide` and `trainer: true`
- **THEN** it is stored, with the trainer flag set
