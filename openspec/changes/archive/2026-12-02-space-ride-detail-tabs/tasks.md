## 1. Layout

- [x] 1.1 Add a blank line above the tab bar in `RideDetail` when the terminal is at least 30 rows tall (`TAB_SPACING_MIN_ROWS`), and take that row from the tab's height only then
- [x] 1.2 Check the export message still shows on its own line between the tab bar and the content

## 2. Tests and checks

- [x] 2.1 Add render tests for the spacing: from 30 rows, a blank line between the date line and the tab bar and between the tab bar and the first frame; at 80×24, no blank line above the tab bar
- [x] 2.2 Update tests that size the tab from the chrome count at 30 rows or more (`9 +`, `40 - 9` and similar in `rideDetail`, `chartsTab`, `mapTab`, `segmentHistoryScreen`) for the extra row
- [x] 2.3 Run typecheck, lint and the full test suite
- [x] 2.4 Run the app against the local cache and check the header and tabs at 80×24 and 120×40
