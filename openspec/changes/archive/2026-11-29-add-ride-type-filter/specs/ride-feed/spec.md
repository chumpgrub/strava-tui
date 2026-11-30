## MODIFIED Requirements

### Requirement: Filter panel
Pressing `f` SHALL open a filter panel with these filters:
- **date range:** all time, last 30 days, last 90 days, this year, or a custom from/to date entered as `YYYY-MM-DD`
- **type:** one ride type, as described below
- **bike:** any, or one of the athlete's bikes by name, including retired bikes and rides with no bike
- **minimum distance:** in the configured distance unit

The type filter SHALL offer these choices, in this order:

| Choice | Matches |
|---|---|
| all | every ride |
| indoor | rides shown with the 🏠 icon: sport type `VirtualRide`, or the trainer flag set |
| outdoor | every ride that is not indoor |
| road | outdoor rides of sport type `Ride` |
| gravel | outdoor rides of sport type `GravelRide` |
| mtb | outdoor rides of sport type `MountainBikeRide` |
| e-bike | outdoor rides of sport type `EBikeRide` |
| e-mtb | outdoor rides of sport type `EMountainBikeRide` |
| velomobile | outdoor rides of sport type `Velomobile` |

An indoor ride SHALL NOT match any of the outdoor types, whatever its sport type. All, indoor and outdoor SHALL always be offered. An outdoor type SHALL be offered only when at least one cached outdoor ride has it, except that the type currently applied SHALL always be offered. Only one type SHALL be chosen at a time.

Applying the panel SHALL filter the feed, and the active filters SHALL be summarised above the table. The type SHALL appear in the summary by its label (for example `mtb`) when it is not all. Filters and search SHALL combine (both must match). Filters SHALL last for the session and SHALL NOT be persisted. An invalid custom date SHALL be reported inline, and the panel SHALL stay open.

#### Scenario: Indoor only
- **WHEN** the user sets type to indoor and applies
- **THEN** only rides with the 🏠 icon are listed, and the summary shows "indoor"

#### Scenario: Mountain bike only
- **WHEN** the cache has road, mtb and virtual rides, and the user sets type to mtb and applies
- **THEN** only outdoor `MountainBikeRide` rides are listed, and the summary shows "mtb"

#### Scenario: Trainer ride is not road
- **WHEN** a ride of sport type `Ride` has the trainer flag set, and the type is road
- **THEN** that ride is not listed; it is listed when the type is indoor

#### Scenario: Only present types offered
- **WHEN** the cache has `Ride`, `VirtualRide` and `MountainBikeRide` rides only
- **THEN** the type choices are all, indoor, outdoor, road and mtb, in that order

#### Scenario: Applied type stays offered
- **WHEN** the type gravel is applied, and a sync removes the last gravel ride
- **THEN** the feed says no rides match, and the panel still offers gravel as the current choice

#### Scenario: Combined with search
- **WHEN** the type is outdoor, minimum distance is 50 km and the search is `gran`
- **THEN** only outdoor rides of at least 50 km whose names fuzzily match `gran` are listed

#### Scenario: Invalid date
- **WHEN** the user enters `2026-13-01` as the from date
- **THEN** the panel shows an error next to that field and does not close

#### Scenario: Nothing matches
- **WHEN** the active filters match no rides
- **THEN** the feed says no rides match and how to clear the filters
