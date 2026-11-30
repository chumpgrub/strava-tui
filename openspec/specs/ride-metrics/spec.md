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

### Requirement: Effective LTHR
The effective lactate threshold heart rate (LTHR) SHALL be the `lthr` config value when it is set. Otherwise it SHALL be estimated as the lower bound of zone 4 of the athlete's cached Strava heart-rate zones, when those zones have at least four zones. Otherwise it SHALL be estimated as 89 % of the `max_hr` config value, rounded to a whole number. Otherwise it SHALL be unknown. The effective LTHR SHALL report which of these sources it came from, so an estimate can be shown as one.

#### Scenario: Config override wins
- **WHEN** `config.toml` sets `lthr = 172` and Strava's heart-rate zone 4 starts at 160 bpm
- **THEN** the effective LTHR is 172 bpm, from config

#### Scenario: Estimated from Strava zones
- **WHEN** `lthr` is not set and Strava's heart-rate zones are 0–120, 120–145, 145–160, 160–175 and 175 and up
- **THEN** the effective LTHR is 160 bpm, estimated from Strava zones

#### Scenario: Estimated from max HR
- **WHEN** `lthr` is not set, no heart-rate zones are cached and `config.toml` sets `max_hr = 190`
- **THEN** the effective LTHR is 169 bpm, estimated from max HR

#### Scenario: Unknown
- **WHEN** `lthr` and `max_hr` are not set and no heart-rate zones are cached
- **THEN** the effective LTHR is unknown

### Requirement: Ride load
Each ride SHALL have a training load in TSS units, computed by the first of these methods that applies, and SHALL record the method used:

1. **Power:** the ride is indoor (sport type `VirtualRide` or the trainer flag set), has a watts stream with at least 30 seconds of power data, and the effective FTP is known. The load SHALL be the ride's TSS, as defined in "Normalized power, IF and TSS".
2. **Heart rate:** the ride has a heartrate stream with at least one value, and the effective LTHR is known. Each sample SHALL earn load for its duration (as for zones: until the next sample, with gaps longer than 30 seconds not counted) at an hourly rate set by its heart rate as a percentage of LTHR: below 81 %, 30 per hour; 81 % to below 90 %, 55; 90 % to below 94 %, 70; 94 % to below 100 %, 80; 100 % to below 103 %, 100; 103 % to below 106 %, 120; 106 % and above, 140. Samples with no heart rate SHALL earn no load. The load SHALL be the total, rounded to a whole number.
3. **Estimate:** the ride has an average heart rate in its summary, and the effective LTHR is known. The load SHALL be the moving time in hours multiplied by the hourly rate of the average heart rate, from the table above, rounded to a whole number. The load SHALL be marked as low confidence.
4. **None:** otherwise the ride SHALL have no load. It SHALL count as zero in daily load and SHALL be reported as having no load.

Outdoor rides SHALL NOT use the power method, even when Strava provides estimated power. A ride whose streams are not cached SHALL use the estimate method until they are, and SHALL be recomputed when they arrive.

#### Scenario: Indoor ride with power
- **WHEN** an indoor ride has 3,600 seconds of moving time at a constant 200 W and the effective FTP is 250 W
- **THEN** its load is 64, by the power method

#### Scenario: Indoor ride without FTP
- **WHEN** an indoor ride has watts and heartrate streams, no FTP is known and the effective LTHR is 170 bpm
- **THEN** its load is computed by the heart-rate method

#### Scenario: An hour at threshold
- **WHEN** an outdoor ride's heartrate stream holds 170 bpm for one hour of riding and the effective LTHR is 170 bpm
- **THEN** its load is 100, by the heart-rate method

#### Scenario: Mixed intensity
- **WHEN** an outdoor ride with an effective LTHR of 170 bpm spends 30 minutes at 170 bpm and 30 minutes at 150 bpm
- **THEN** its load is 78 (50 plus 27.5, rounded)

#### Scenario: Café stop not counted
- **WHEN** an outdoor ride's time stream jumps by 1,200 seconds during a café stop
- **THEN** those 1,200 seconds earn no load

#### Scenario: No streams cached yet
- **WHEN** a ride's streams are not cached, its average heart rate is 150 bpm, its moving time is 2 hours and the effective LTHR is 170 bpm
- **THEN** its load is 110, by the estimate method, marked as low confidence

#### Scenario: No heart rate and no power
- **WHEN** an outdoor ride has no heartrate stream and no average heart rate
- **THEN** it has no load, and it counts as zero in its day's load
