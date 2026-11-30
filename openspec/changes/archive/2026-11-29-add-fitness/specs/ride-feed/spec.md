## MODIFIED Requirements

### Requirement: Keyboard navigation
The feed SHALL support these keys:

| Key | Action |
|---|---|
| `j` / `↓` | Move the selection down one row |
| `k` / `↑` | Move the selection up one row |
| `g` | Jump to the first row |
| `G` | Jump to the last row |
| `PgDn` / `PgUp` | Move one screen down or up |
| `Enter` | Open the selected ride |
| `F` | Open the Fitness screen, as described in `fitness-screen` |

The selected row SHALL be highlighted across the full width of the table (every visible column and the gaps between them), and SHALL also be marked with `›`, so it stays identifiable in terminals without colour. The highlight SHALL be a subtle variation of the terminal's own background colour: slightly lighter on a dark background, slightly darker on a light one. Text on the selected row keeps its normal colours. When the terminal does not report its background, a neutral shade suited to a dark background SHALL be used, or one suited to a light background when the environment indicates one. The visible window SHALL scroll to keep the selection on screen, sized to the terminal height. The selection SHALL stop at the first and last rows, without wrapping around. `F` SHALL NOT open the Fitness screen while the search box or the filter panel has focus.

#### Scenario: Scrolling past the window
- **WHEN** the screen shows 20 rows and the user presses `j` on the 20th
- **THEN** the list scrolls by one row and the 21st ride is selected

#### Scenario: Jump to bottom
- **WHEN** 1,200 rides are listed and the user presses `G`
- **THEN** the oldest ride is selected and visible

#### Scenario: Full-width highlight
- **WHEN** a ride is selected in a 120-column terminal
- **THEN** that row's highlight covers every visible column from the date to the last column, not just the name

#### Scenario: Highlight follows the terminal background
- **WHEN** the terminal reports a background of `#1e1e2e`
- **THEN** the selected row's background is a slightly lighter shade of it, not an unrelated colour such as blue

#### Scenario: Background not reported
- **WHEN** the terminal does not answer the background query within 200 ms
- **THEN** the feed still starts, using the fallback highlight shade

#### Scenario: Top boundary
- **WHEN** the first row is selected and the user presses `k`
- **THEN** the selection stays on the first row

#### Scenario: Open the Fitness screen
- **WHEN** the feed is shown and the user presses `F`
- **THEN** the Fitness screen opens

#### Scenario: F typed into search
- **WHEN** the search box is open and the user types `F`
- **THEN** `F` is added to the search text and the Fitness screen does not open
