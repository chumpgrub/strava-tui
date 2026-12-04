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
| indoor | sport type `VirtualRide`, or the trainer flag set |
| outdoor | every ride that is not indoor |
| road | outdoor rides of sport type `Ride` |
| gravel | outdoor rides of sport type `GravelRide` |
| mtb | outdoor rides of sport type `MountainBikeRide` |
| e-bike | outdoor rides of sport type `EBikeRide` |
| e-mtb | outdoor rides of sport type `EMountainBikeRide` |
| velomobile | outdoor rides of sport type `Velomobile` |

An indoor ride SHALL NOT match any of the outdoor types, whatever its sport type. All, indoor and outdoor SHALL always be offered. An outdoor type SHALL be offered only when at least one cached outdoor ride has it, except that the type currently applied SHALL always be offered. Only one type SHALL be chosen at a time.

The panel SHALL open with the date range field selected, and SHALL support these keys:

| Key | Action |
|---|---|
| `j` / `↓` / `Tab` | Select the next field, wrapping from the last field to the first |
| `k` / `↑` / `Shift+Tab` | Select the previous field, wrapping from the first field to the last |
| `l` / `→` | On the date range, type or bike field, the next choice, wrapping around; on a text field, move the text cursor right |
| `h` / `←` | On the date range, type or bike field, the previous choice, wrapping around; on a text field, move the text cursor left |
| `Backspace` | On a text field, delete the character before the text cursor |
| `Enter` | Apply the filters and close the panel |
| `Esc` | Close the panel without changing the filters |

The from and to fields are shown only while the date range is custom. The text fields SHALL accept only the characters their values can contain: digits and `-` for the from and to dates, and digits and `.` for the minimum distance. Any other character typed into them SHALL be ignored, so `h`, `j`, `k` and `l` are never typed into a text field; `j` and `k` move between fields from any field, and `h` and `l` do nothing on a text field. The panel SHALL show a hint line naming its keys, for example `↑/↓ j/k move · ←/→ h/l change · Enter apply · Esc cancel`.

Applying the panel SHALL filter the feed, and the active filters SHALL be summarised above the table. The type SHALL appear in the summary by its label (for example `mtb`) when it is not all. Filters and search SHALL combine (both must match). Filters SHALL last for the session and SHALL NOT be persisted. An invalid custom date SHALL be reported inline, and the panel SHALL stay open.

#### Scenario: Indoor only
- **WHEN** the user sets type to indoor and applies
- **THEN** only rides whose type column shows `indoor` are listed, and the summary shows "indoor"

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

#### Scenario: Vim keys choose a filter
- **WHEN** the cache has road and mtb rides, the user presses `f`, then `j`, `l`, `l`, `l`, `l` and `Enter`
- **THEN** the type is set to mtb (all → indoor → outdoor → road → mtb), and the summary shows "mtb"

#### Scenario: Vim keys and arrows are interchangeable
- **WHEN** the user opens the panel and presses `j`, `j`, `k`, then `↓`, `↑`
- **THEN** the type field is selected, the same as after `↓`, `↓`, `↑`, `↓`, `↑`

#### Scenario: Moving wraps around
- **WHEN** the panel is open with the date range field selected and the user presses `k`
- **THEN** the minimum distance field is selected

#### Scenario: h and l cycle choices backwards and forwards
- **WHEN** the date range field shows all time and the user presses `h`
- **THEN** it shows custom, and a further `l` shows all time again

#### Scenario: j and k leave a text field without typing
- **WHEN** the minimum distance field is selected and empty, and the user types `5`, `0`, then `k`
- **THEN** the minimum distance reads `50` and the bike field is selected

#### Scenario: Letters are ignored in text fields
- **WHEN** the from field is selected and the user types `2026-0h1l-01`
- **THEN** the from field reads `2026-01-01`

#### Scenario: Arrows still edit text
- **WHEN** the minimum distance field reads `50` with the text cursor at the end, and the user presses `←`, then types `.`
- **THEN** the field reads `5.0`
