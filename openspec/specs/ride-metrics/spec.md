# ride-metrics Specification

## Purpose

Defines the ride metrics strava-tui computes locally from cached streams rather than reading from Strava: normalized power, intensity factor and TSS, time in heart-rate and power zones, and distance splits, plus which FTP and zones they use.

## Requirements

### Requirement: Effective FTP
The effective FTP SHALL be the `ftp` config value when it is set, otherwise the athlete's FTP from Strava when it is positive, otherwise unknown. Metrics that need FTP SHALL be unavailable when it is unknown.

#### Scenario: Config override wins
- **WHEN** Strava reports an FTP of 240 W and `config.toml` sets `ftp = 255`
- **THEN** the effective FTP is 255 W

#### Scenario: No FTP anywhere
- **WHEN** Strava reports no FTP and `ftp` is not set
- **THEN** IF and TSS are unavailable and power zones cannot be computed

### Requirement: Normalized power, IF and TSS
For a ride with a watts stream, normalized power (NP) SHALL be the fourth root of the mean of the fourth powers of the 30-second rolling average of power, with the stream resampled to one value per second over its recorded time. NP SHALL be unavailable when the ride has less than 30 seconds of power data. Intensity factor SHALL be `NP / FTP`, shown to two decimal places. TSS SHALL be `(moving_time_s × NP × IF) / (FTP × 3600) × 100`, rounded to a whole number. Max power SHALL be the highest value in the watts stream, or Strava's max power when there is no stream. When there is no watts stream, NP, IF and TSS SHALL be unavailable.

#### Scenario: Steady effort
- **WHEN** a ride has 3,600 seconds of moving time at a constant 200 W and the effective FTP is 250 W
- **THEN** NP is 200 W, IF is 0.80 and TSS is 64

#### Scenario: Variable effort raises NP
- **WHEN** a ride alternates 60 seconds at 300 W with 60 seconds at 100 W for an hour
- **THEN** NP is greater than the 200 W average power

#### Scenario: Very short power data
- **WHEN** a ride's watts stream covers 20 seconds
- **THEN** NP, IF and TSS are unavailable

### Requirement: Time in zones
Time in heart-rate zones SHALL be computed from the heartrate and time streams, using the athlete's heart-rate zones from Strava. Time in power zones SHALL be computed from the watts and time streams, using Coggan's seven zones derived from the effective FTP (lower bounds at 0, 55, 75, 90, 105, 120 and 150% of FTP) when `ftp` is set in config, and otherwise the athlete's power zones from Strava, or Coggan's zones from Strava's FTP when Strava returns no power zones. Each sample SHALL count for the time until the next sample, and gaps longer than 30 seconds SHALL be treated as pauses and not counted. A value belongs to the zone whose lower bound it is at or above and whose upper bound it is below. The last zone has no upper bound.

#### Scenario: Pause excluded
- **WHEN** a ride's time stream jumps by 600 seconds while the rider is stopped at a café
- **THEN** those 600 seconds are not counted in any zone

#### Scenario: Boundary value
- **WHEN** heart-rate zone 2 is 120–145 and zone 3 starts at 145
- **THEN** a sample of 145 bpm counts toward zone 3

#### Scenario: Override FTP drives power zones
- **WHEN** `ftp = 300` is set in config
- **THEN** power zone 4 (threshold) is 270–315 W, derived from 300 W, whatever zones Strava returns

### Requirement: Distance splits
Splits SHALL be computed from the distance and time streams, one per full kilometre when units are metric or per full mile when imperial, plus a final partial split for the remainder when it is at least 10% of a full split. Each split SHALL report its distance, moving time, average speed (distance over moving time), elevation change (from the altitude stream, when present) and time-weighted average heart rate (when a heartrate stream is present). Split boundaries SHALL be placed by interpolating between the samples on either side. Moving time SHALL count the time Strava's moving stream marks as moving, or, when the ride has no moving stream, all time except gaps longer than 30 seconds between samples, as for zones.

#### Scenario: Metric splits
- **WHEN** units are metric and a ride covers 42.3 km
- **THEN** there are 42 full 1 km splits and a 43rd partial split of 0.3 km

#### Scenario: Stops excluded from splits
- **WHEN** a rider covers a 1 km split in 200 seconds of riding plus a 200-second stop that Strava marks as not moving
- **THEN** the split's time is 3:20 and its average speed is 18 km/h

#### Scenario: Short remainder dropped
- **WHEN** units are imperial and a ride covers 20.05 miles
- **THEN** there are 20 splits and no partial split

#### Scenario: No altitude
- **WHEN** a virtual ride has no altitude stream
- **THEN** each split's elevation change is unavailable
