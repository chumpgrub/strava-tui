# route-map Specification

## Purpose

Draws a ride's route on the braille canvas without basemap tiles. It defines where the route comes from, how it is projected and fitted to the available cells, how it is coloured by a metric, how start, finish and cursor markers appear, and how zoom and pan change the view.

## Requirements

### Requirement: Route source
The route SHALL be taken from the first of these sources that has at least two valid points: the ride's cached `latlng` stream, then the encoded polyline in the cached detail (`map.polyline`), then the summary polyline (`map.summary_polyline`). A point is valid when its latitude is between −90 and 90 and its longitude between −180 and 180, both finite. Encoded polylines SHALL be decoded with the standard Google polyline algorithm at 5-decimal precision. A route drawn from the `latlng` stream SHALL keep one point per stream sample, so a point can be matched to the same sample on the charts; a route drawn from a polyline SHALL be marked as not matched to samples. When no source has two valid points, the ride SHALL be reported as having no route.

#### Scenario: Stream preferred
- **WHEN** a ride has a cached `latlng` stream, a detail polyline and a summary polyline
- **THEN** the route is drawn from the `latlng` stream and is matched to samples

#### Scenario: Summary polyline before streams load
- **WHEN** a ride has a summary polyline and no cached detail or streams
- **THEN** the route is drawn from the summary polyline and is marked as not matched to samples

#### Scenario: Invalid points skipped
- **WHEN** a `latlng` stream contains a `[0, 200]` point among valid ones
- **THEN** that point is not drawn and the line is broken there

#### Scenario: No route
- **WHEN** a ride has no `latlng` stream and empty polylines
- **THEN** the ride is reported as having no route and nothing is drawn

### Requirement: Projection and fit
Points SHALL be projected with Web Mercator. At zoom 1×, the route's projected bounding box SHALL be scaled to the largest size that fits within the canvas in dots, leaving at least one dot of margin on each side, and centred. The scale SHALL be the same horizontally and vertically in dots, so the route keeps its shape. North SHALL be up. A route whose points all project to the same place SHALL be drawn as one dot in the centre.

#### Scenario: Shape preserved
- **WHEN** a route whose bounding box is twice as wide as it is tall in projected units is drawn on a 40×10 canvas (80×40 dots)
- **THEN** the route spans 38 dots down and 76 dots across, and is centred horizontally

#### Scenario: Tall route in a wide canvas
- **WHEN** a route that runs due north for 10 km is drawn on an 80×10 canvas
- **THEN** it is drawn as a vertical line in the middle columns, spanning the canvas height less the margins

### Requirement: Route lines
Consecutive valid points SHALL be joined by continuous lines on the canvas. No line SHALL be drawn across an invalid point. Lines and points outside the canvas SHALL be clipped without error.

#### Scenario: Clipped when zoomed
- **WHEN** a route is drawn at 8× zoom so that most of it falls outside the canvas
- **THEN** only the part inside the canvas is drawn and no error is raised

### Requirement: Metric colouring
A route matched to samples SHALL be colourable by one of these metrics: speed, heart rate, power or grade. Each line between two points SHALL take the colour of the metric's value at the later point, on a 6-step gradient from low to high. For speed, heart rate and power, the low and high ends SHALL be the 5th and 95th percentiles of the ride's values, with values beyond them clamped to the end steps. For grade, the ends SHALL be fixed at −8 % and +8 %. A line whose value is missing SHALL be drawn in the default foreground. A metric with no values on the ride SHALL be reported as unavailable. Where lines overlap in a cell, the colour of the later part of the ride SHALL win. A route that isn't matched to samples SHALL NOT be coloured. The colouring SHALL report the low and high values of its range, so the caller can show a legend.

#### Scenario: Heart-rate colouring
- **WHEN** a route is coloured by heart rate, the 5th percentile is 112 bpm and the 95th is 171 bpm
- **THEN** lines at or below 112 bpm use the first gradient step, lines at or above 171 bpm use the last, and the reported range is 112–171 bpm

#### Scenario: Missing values
- **WHEN** a route is coloured by heart rate and the heart-rate stream has a gap of 5 minutes
- **THEN** that stretch is drawn in the default foreground and the rest is coloured

#### Scenario: Unavailable metric
- **WHEN** a ride has no watts stream
- **THEN** power colouring is reported as unavailable

### Requirement: Route markers
The map SHALL mark the start with `▶` and the finish with `■`, replacing the braille cell under each. When the start and finish fall in the same cell, that cell SHALL show `◆`. A cursor marker, when given a sample, SHALL show `●` in inverse video at the cell of that sample's point, drawn above the start and finish markers. Markers outside the view SHALL NOT be drawn. Markers SHALL be recognisable without colour.

#### Scenario: Out-and-back ride
- **WHEN** a ride starts in one town and finishes in another
- **THEN** `▶` is drawn at the first point and `■` at the last

#### Scenario: Loop ride
- **WHEN** a ride starts and finishes at the same house
- **THEN** one `◆` is drawn there

### Requirement: Viewport zoom and pan
The view SHALL have a zoom level from 1× to 64×, in factors of 2, and a centre in projected coordinates. Zooming SHALL keep the current centre. Panning SHALL move the centre by a quarter of the view's width or height. The centre SHALL be clamped so that the view always overlaps the route's bounding box. Resetting SHALL return to 1× with the centre at the middle of the route. A centre SHALL be kept when the canvas is resized. A caller SHALL be able to ask whether a point is inside the view, and to re-centre the view on a point at the current zoom.

#### Scenario: Zoom keeps the centre
- **WHEN** the view is at 2× centred on a point and is zoomed in
- **THEN** the view is at 4× with the same centre and shows half the width and height

#### Scenario: Zoom limits
- **WHEN** the view is at 64× and is zoomed in, or at 1× and is zoomed out
- **THEN** the zoom level does not change

#### Scenario: Pan stops at the route
- **WHEN** the view is at 4× and is panned east repeatedly
- **THEN** the view stops moving once its western edge reaches the route's eastern edge, and part of the route stays in view

### Requirement: Map sizing
The map SHALL draw into exactly the number of columns and rows it is given. When given fewer than 4 columns or 2 rows, it SHALL draw nothing and report that it doesn't fit.

#### Scenario: Too small
- **WHEN** the map is given 3 columns
- **THEN** it reports that it doesn't fit and renders nothing
