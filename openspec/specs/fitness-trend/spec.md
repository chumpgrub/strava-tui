# fitness-trend Specification

## Purpose

Turns per-ride training loads into a day-by-day fitness, fatigue and form trend, with the form label, ramp rate and period totals the Fitness screen shows. All values are local estimates; Strava's API provides none of them.

## Requirements

### Requirement: Daily load
Each calendar day SHALL have a load: the sum of the loads, as defined in `ride-metrics`, of the rides that started on that day in the ride's local time. A ride with no load SHALL count as zero. A day with no rides SHALL have a load of zero. Days SHALL run from the local date of the athlete's first cached ride to today's local date.

#### Scenario: Two rides in a day
- **WHEN** rides with loads of 45 and 60 both start on 12 November in local time
- **THEN** the load for 12 November is 105

#### Scenario: Local date, not UTC
- **WHEN** a ride starts at 23:30 local time on 12 November, which is 13 November in UTC
- **THEN** its load counts toward 12 November

#### Scenario: Rest day
- **WHEN** no ride starts on 13 November
- **THEN** the load for 13 November is 0

### Requirement: Fitness, fatigue and form
For each day, fitness (CTL) SHALL be `CTL₋₁ + (load − CTL₋₁) / 42` and fatigue (ATL) SHALL be `ATL₋₁ + (load − ATL₋₁) / 7`, where `₋₁` is the previous day's value and `load` is the day's load. Form (TSB) SHALL be `CTL₋₁ − ATL₋₁`, so a day's form reflects how fresh the athlete was before that day's riding. On the day before the first ride, CTL and ATL SHALL both be 0. Values SHALL be kept unrounded and rounded only for display, to whole numbers.

#### Scenario: First ride
- **WHEN** the athlete's only ride has a load of 100
- **THEN** on that day CTL is 2.38, ATL is 14.29 and TSB is 0, and on the next day TSB is −11.90

#### Scenario: Steady training
- **WHEN** the athlete has a load of 50 every day for 200 days
- **THEN** CTL and ATL are both within 1 of 50 on the last day, and TSB is within 1 of 0

### Requirement: Form label
Form SHALL be labelled from TSB: above 5, "Fresh"; from −10 to 5, "Neutral"; from −30 to below −10, "Optimal"; below −30, "Overreaching". The label SHALL use the unrounded TSB.

#### Scenario: Optimal training
- **WHEN** today's TSB is −18
- **THEN** form is labelled "Optimal"

#### Scenario: Boundaries
- **WHEN** today's TSB is exactly 5, or exactly −10
- **THEN** form is labelled "Neutral"

#### Scenario: Overreaching
- **WHEN** today's TSB is −34
- **THEN** form is labelled "Overreaching"

### Requirement: Fitness change and ramp rate
The fitness change SHALL be today's CTL minus the CTL 7 days earlier. The ramp rate SHALL be the average weekly change in CTL over the last 28 days: today's CTL minus the CTL 28 days earlier, divided by 4. Before there are 7 or 28 days of history, the missing earlier values SHALL be taken as 0.

#### Scenario: Building fitness
- **WHEN** today's CTL is 54, it was 51 seven days ago and 46 twenty-eight days ago
- **THEN** the fitness change is +3 and the ramp rate is +2 per week

### Requirement: Period totals
The trend SHALL provide totals per week (Monday to Sunday, as in the feed's weekly sparkline) and per calendar month, each with the number of rides, distance, moving time, elevation gain and load. Every period in the requested range SHALL be included, with zeros for periods without rides. Periods SHALL be listed newest first, and the current period SHALL include today.

#### Scenario: Week with rides
- **WHEN** a week has three rides of 40 km, 25 km and 60 km with loads 70, 40 and 110
- **THEN** that week's totals show 3 rides, 125 km and a load of 220

#### Scenario: Empty month
- **WHEN** the athlete didn't ride in August
- **THEN** August is listed with zero rides, distance, time, elevation and load

### Requirement: Trend kept current
The trend SHALL reflect the current cached rides and loads: it SHALL change when a ride is added or removed, when a ride's load is recomputed (for example when its streams arrive), and when the effective FTP or LTHR changes. The trend SHALL report how many rides in a date range used each load method, how many are low confidence, and how many have no load.

#### Scenario: Streams arrive
- **WHEN** a ride's load changes from an estimate of 110 to 96 from its streams
- **THEN** that day's load and every later day's CTL, ATL and TSB reflect 96

#### Scenario: Method counts
- **WHEN** a range contains 12 rides, 4 by power, 6 by heart rate and 2 by estimate
- **THEN** the trend reports 4 power, 6 heart-rate, 2 estimated (low confidence) and 0 with no load
