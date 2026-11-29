## MODIFIED Requirements

### Requirement: Opening a ride
Pressing `Enter` on a selected ride SHALL open the ride detail screen for that ride, as described in `ride-detail`. `Esc` SHALL return to the feed with the same selection, search, filters and scroll position.

#### Scenario: Open and return
- **WHEN** the user opens the 40th ride and presses `Esc`
- **THEN** the feed shows the 40th ride selected, with the scroll position and filters as before

#### Scenario: Opens ride detail
- **WHEN** the user presses `Enter` on a ride
- **THEN** the ride detail screen opens on its Overview tab for that ride
