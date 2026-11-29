# braille-charts Specification

## Purpose

Draws high-resolution line and area graphics in the terminal with Unicode braille characters. Stream charts and the elevation profile use it now, and the route map will use it later. It defines how dots map to cells, how colour is chosen, and how a data series is fitted to the available space.

## Requirements

### Requirement: Braille dot canvas
The renderer SHALL draw on a canvas of `columns × rows` terminal cells, where each cell holds a grid of 2 dots across and 4 dots down. Dot `(x, y)` SHALL be in cell `(⌊x/2⌋, ⌊y/4⌋)`, with `(0, 0)` at the top left. A cell with at least one dot set SHALL render as the Unicode braille character (U+2800–U+28FF) for exactly the dots that are set. A cell with no dots SHALL render as a space. Dots outside the canvas SHALL be ignored without error. Every rendered row SHALL be exactly `columns` cells wide.

#### Scenario: Single dot
- **WHEN** dot `(1, 3)` is set on a 1×1 canvas
- **THEN** the canvas renders `⢀` (U+2880)

#### Scenario: Full cell
- **WHEN** all eight dots of a cell are set
- **THEN** the cell renders `⣿` (U+28FF)

#### Scenario: Out of bounds
- **WHEN** dot `(-1, 2)` or `(40, 0)` is set on a 10×2 canvas
- **THEN** nothing is drawn and no error is raised

### Requirement: Lines and fills
The renderer SHALL draw straight lines between two dot coordinates so that each dot touches the next (no gaps), including vertical and steep lines. It SHALL fill a dot column from a given y down to the bottom of the canvas, for area charts.

#### Scenario: Steep line is continuous
- **WHEN** a line is drawn from dot `(0, 0)` to dot `(1, 15)`
- **THEN** every dot row from 0 to 15 has a set dot in column 0 or 1

### Requirement: Cell colour
Each drawing operation SHALL accept an optional colour. A cell's colour SHALL be the colour of the last operation that set a dot in it. Cells with no colour SHALL render in the terminal's default foreground. A cell MAY additionally carry a background highlight, which SHALL NOT change its dots.

#### Scenario: Last write wins
- **WHEN** a red dot and then a blue dot are set in the same cell
- **THEN** the cell shows both dots and is blue

### Requirement: Series downsampling
A chart SHALL map a series of `(x, value)` samples onto the canvas width in dots. When more than one sample falls in a dot column, the column SHALL show the range from the minimum to the maximum value in it, so short spikes stay visible. A line chart SHALL join adjacent dot columns. An area chart SHALL fill each column from its maximum value down to the bottom. The y range SHALL run from the series minimum to its maximum. A series whose values are all equal SHALL be drawn as a flat line in the middle of the chart.

#### Scenario: Spike survives downsampling
- **WHEN** a 10,000-sample heart-rate series that is 140 bpm except for one sample at 190 bpm is drawn 60 cells wide
- **THEN** the chart's maximum label is 190 and the column containing that sample reaches the top dot row

#### Scenario: Flat series
- **WHEN** every value in a series is 90
- **THEN** a horizontal line is drawn through the middle of the chart and no error is raised

### Requirement: Gaps in a series
A chart SHALL NOT draw a line across missing values (null or non-finite) or across a gap in x that the caller marks as a break, such as a pause in a time axis. Such a stretch SHALL stay empty. A series with no usable values SHALL be reported as empty so the caller can show a note instead of a chart.

#### Scenario: Missing power values
- **WHEN** a watts series has null values for 30 seconds in the middle
- **THEN** the chart is blank over that stretch and drawn on either side of it

#### Scenario: All values missing
- **WHEN** every value in a series is null
- **THEN** the chart reports it is empty and draws nothing

### Requirement: Axis labels
A chart SHALL reserve a left gutter of fixed width that shows the maximum value on its top row and the minimum value on its bottom row, formatted by the caller, for example with units. A chart stack SHALL be able to show one x-axis row under the last chart, with tick labels at evenly spaced positions that don't overlap, formatted by the caller. The gutter width SHALL be the same for every chart in a stack, so their x positions line up.

#### Scenario: Elevation labels
- **WHEN** an elevation series from 112 m to 486 m is charted with metric units
- **THEN** the gutter shows `486 m` on the top row and `112 m` on the bottom row

#### Scenario: Ticks don't overlap
- **WHEN** an x axis of 0–84 km is drawn 40 cells wide
- **THEN** the tick labels are separated by at least one space and the last one doesn't run past the right edge

### Requirement: Sizing
A chart SHALL draw into exactly the number of columns and rows it is given, including the gutter. When it gets fewer than 2 rows, or fewer columns than the gutter plus 4, it SHALL draw nothing and report that it doesn't fit.

#### Scenario: Too narrow
- **WHEN** a chart is given 8 columns with a 7-column gutter
- **THEN** it reports that it doesn't fit and renders nothing
