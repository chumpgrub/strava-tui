## Why

On the ride detail screen the tab bar sits directly under the ride's meta line (date, type, bike, device), so it reads as a third header line rather than as navigation. One blank line above it sets the tabs apart without spending more than a row.

## What Changes

- A blank line between the header's meta line and the tab bar, matching the blank line already between the tab bar and the tab's content, when the terminal is at least 30 rows tall.
- Below 30 rows the layout stays as it is today. At 80×24 the extra row would cost more than a row: the Overview would lose its elevation profile, the Charts tab would show 2 charts instead of 3, and an indoor ride's Zones tab would overflow and push the header off screen.
- The tabs themselves are unchanged: the active tab stays bracketed and orange, the others dimmed.
- From 30 rows, every tab gets one row less height. The frames, charts, map and tables already fit what they're given, so they shrink by a row.

Options considered and not chosen: a rule under the tab bar with the active tab underlined (+2 rows), a filled orange active tab (+1 row), and folder-style boxed tabs (+3 rows).

## Capabilities

### New Capabilities
<!-- none -->

### Modified Capabilities
- `ride-detail`: the Tabs and keys requirement gains the blank line separating the tab bar from the header.

## Impact

- `src/screens/RideDetail/RideDetail.tsx`: the blank line above the tab bar from 30 rows, and one more chrome row when it's shown.
- Tests that size the terminal from the chrome count at 30 rows or more (`rideDetail`, `chartsTab`, `mapTab`, `segmentHistoryScreen`) need the extra row.
- No data, key or dependency changes.
