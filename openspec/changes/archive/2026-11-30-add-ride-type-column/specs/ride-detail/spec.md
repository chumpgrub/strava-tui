## MODIFIED Requirements

### Requirement: Ride header
The ride detail screen SHALL show a header with the ride's name, local date and start time, the ride's type label as shown in the feed's type column followed by its Strava sport type in parentheses (for example `mtb (MountainBikeRide)`, or the sport type alone when it has no type label), bike name (or "no bike", or "unknown bike" when the gear ID isn't cached), and the recording device name when Strava provides one. The header SHALL NOT show an indoor/outdoor icon. The header SHALL render from the cached summary alone, before any detail has loaded.

#### Scenario: Header before detail loads
- **WHEN** the user opens a ride whose detail is not cached and the network is slow
- **THEN** the header shows the name, date, time, type, sport type and bike immediately, and the device name appears once the detail has loaded

#### Scenario: Ride without a bike
- **WHEN** a ride has no gear ID
- **THEN** the header shows "no bike"

#### Scenario: Type in the header
- **WHEN** the user opens a virtual ride
- **THEN** the header shows `indoor (VirtualRide)` and no 🏠 or 🚴 icon
