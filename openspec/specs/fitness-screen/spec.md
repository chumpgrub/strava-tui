# fitness-screen Specification

## Purpose

The Fitness screen shows how the athlete's training is trending: fitness, fatigue and form over a chosen range, the daily load behind them, the rides on any day, and weekly or monthly totals. Every number on it is a local estimate, and the screen says so and shows where its inputs came from.

## Requirements

### Requirement: Opening and closing
Pressing `F` on the feed SHALL open the Fitness screen on top of the feed. `Esc` SHALL return to the feed with the same selection, search, filters and scroll position as before. The screen SHALL open on the 3-month range, with the cursor on today and the totals showing weeks. The screen SHALL work entirely from the local cache; opening it SHALL NOT send any request to Strava.

#### Scenario: Open and return
- **WHEN** the 15th ride is selected in the feed, the user presses `F`, then `Esc`
- **THEN** the Fitness screen is shown, and then the feed shows the 15th ride selected as before

#### Scenario: Offline
- **WHEN** the app is offline and the user presses `F`
- **THEN** the Fitness screen shows the trend from the cached rides

### Requirement: Layout
From top to bottom, the screen SHALL show:

1. A title line: "Fitness", a note that the values are estimates, and the range selector with the active range marked in a way that does not rely on colour.
2. Summary cards: fitness (CTL) with its 7-day change, fatigue (ATL), form (TSB) with its label, and the ramp rate per week, all as defined in `fitness-trend` and all for today.
3. A sources line: the effective FTP and LTHR and where each came from (config, Strava, or estimated from Strava zones or max HR), and the number of rides in the range by load method, including how many are low-confidence estimates and how many have no load.
4. The readout line at the cursor.
5. A chart of fitness and fatigue as two lines in different colours, with a label naming each, sharing one y axis.
6. A chart of form as a line, with a zero line, so positive and negative form can be told apart without colour.
7. A chart of daily load as an area.
8. One x-axis row of dates, shared by the three charts, with the cursor marked on it.
9. The totals table.

The three charts SHALL share the same date range and the same columns, so a column means the same day on each. CTL, ATL and TSB SHALL be shown as whole numbers, and the ramp rate to one decimal place.

#### Scenario: Summary cards
- **WHEN** today's CTL is 54, it was 51 seven days ago, ATL is 61, TSB is −7 and the ramp rate is +2.0
- **THEN** the cards show fitness 54 (+3 in 7 days), fatigue 61, form −7 Neutral and ramp +2.0 per week

#### Scenario: Sources
- **WHEN** the FTP comes from Strava, the LTHR is estimated from Strava zones, and the range has 4 power, 6 heart-rate and 2 estimated rides
- **THEN** the sources line names both sources and shows 4 power, 6 HR and 2 estimated

### Requirement: Range
`1`, `2`, `3` and `4` SHALL show the last 6 weeks, 3 months, 1 year, or everything from the first cached ride, each ending today. Changing the range SHALL redraw the charts over the new range; it SHALL NOT change any CTL, ATL or TSB value, which always count every ride from the first. When the cursor's date is inside the new range it SHALL stay there; otherwise it SHALL move to today.

#### Scenario: One year
- **WHEN** the user presses `3`
- **THEN** the charts cover the last 365 days ending today and the range selector marks "1 year"

#### Scenario: Values independent of range
- **WHEN** the cursor is on 1 November with CTL 48 on the 3-month range, and the user presses `1`
- **THEN** the cursor is still on 1 November and the readout still shows CTL 48

### Requirement: Cursor and readout
The cursor SHALL be a day. `h` / `←` and `l` / `→` SHALL move it one chart column left or right, to the first day in that column, skipping columns with no day, as the Charts tab's cursor does. `H` / `L` SHALL move it ten columns. `g` / `G` SHALL move it to the first and last day of the range. The cursor SHALL be shown on all three charts and on the x axis. The readout SHALL show the cursor's date, its CTL, ATL and TSB, its total load, and each ride that started that day with its name, its load and its method; low-confidence loads SHALL be marked as estimated, and rides with no load SHALL say so. A day with no rides SHALL say it was a rest day.

#### Scenario: Day with two rides
- **WHEN** the cursor is on a day with Hilly Loop (load 45, heart rate) and Zwift Climb (load 60, power)
- **THEN** the readout shows the date, CTL, ATL, TSB, a load of 105, and both rides with their loads and methods

#### Scenario: Estimated ride
- **WHEN** the cursor is on a day whose only ride has an estimated load of 110
- **THEN** the readout shows 110 marked as estimated

#### Scenario: Cursor stops at today
- **WHEN** the cursor is on today and the user presses `l`
- **THEN** the cursor stays on today

### Requirement: Totals
The totals table SHALL list weekly totals, or monthly totals after `w` is pressed, with `w` switching back, as defined in `fitness-trend`: period, rides, distance, moving time, elevation gain and load, newest first, for the periods in the range, in the configured units and with the feed's number formats. It SHALL show as many periods as fit in the rows left below the charts.

#### Scenario: Monthly totals
- **WHEN** the totals show weeks and the user presses `w`
- **THEN** the totals show calendar months, newest first

### Requirement: Fitness keys in help
The help overlay, opened with `?` on the Fitness screen, SHALL list the screen's keys: `1`–`4`, `h` / `←`, `l` / `→`, `H` / `L`, `g` / `G`, `w` and `Esc`, with the global keys.

#### Scenario: Help on the Fitness screen
- **WHEN** the user presses `?` on the Fitness screen
- **THEN** the overlay lists the global keys and the Fitness keys above

### Requirement: Live updates
While the Fitness screen is open, it SHALL update without user action when a ride's load changes, for example when the background stream backfill caches a ride's streams, and when a sync adds or removes rides. While rides in the cache still lack streams, the sources line SHALL say how many of the cached rides have streams and that the rest are being fetched in the background.

#### Scenario: Backfill progress
- **WHEN** 812 of 1,240 cached rides have streams and the backfill is running
- **THEN** the screen says streams are cached for 812 of 1,240 rides and the rest are being fetched in the background

#### Scenario: Load changes while open
- **WHEN** the screen is open and the backfill caches the streams of a ride in the range, changing its load
- **THEN** the charts, cards and readout show the new values

### Requirement: Missing data and sizing
When no rides are cached, the screen SHALL say so and that rides appear after the first sync, instead of the charts. When rides are cached but none has a load, it SHALL show a muted note saying what's needed: an FTP for indoor rides with power, and `lthr` or `max_hr` in `config.toml`, or heart-rate zones on Strava, for rides with heart rate. When the LTHR is unknown but some rides have power loads, the sources line SHALL say that heart-rate rides have no load and how to set LTHR. When the terminal is short, the totals table SHALL be dropped first, then the form chart, each without breaking the layout; when even the fitness and load charts don't fit, the screen SHALL show a muted note that the terminal is too small.

#### Scenario: No rides
- **WHEN** the cache holds no rides and the user presses `F`
- **THEN** the screen says there are no rides yet and that they appear after the first sync

#### Scenario: No loads at all
- **WHEN** every cached ride is outdoor without heart rate
- **THEN** the screen shows a muted note naming FTP, `lthr`, `max_hr` and Strava heart-rate zones, instead of the charts

#### Scenario: LTHR unknown
- **WHEN** no LTHR can be found and the range has indoor rides with power loads
- **THEN** the sources line says heart-rate rides have no load and to set `lthr` or `max_hr` in `config.toml`

#### Scenario: Short terminal
- **WHEN** the terminal is 24 rows tall
- **THEN** the totals table is not shown, and the fitness, form and load charts still are, or the form chart is dropped too when they don't fit
