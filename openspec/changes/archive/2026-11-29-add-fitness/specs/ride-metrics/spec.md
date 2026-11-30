## ADDED Requirements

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
