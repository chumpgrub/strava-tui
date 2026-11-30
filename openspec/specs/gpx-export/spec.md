# gpx-export Specification

## Purpose

Exports a ride's GPS track and sensor data from the local cache as a GPX 1.1 file, so it can be loaded into bike computers, route planners and other analysis tools without going through strava.com.

## Requirements

### Requirement: GPX document
The export SHALL be a GPX 1.1 document, encoded as UTF-8, with the `creator` attribute `strava-tui`, containing one track (`trk`) with one segment (`trkseg`). The document's metadata time and the track SHALL carry the ride's start time in UTC. The track SHALL have the ride's name as its `name` and the ride's sport type as its `type`. Text from the ride, such as its name, SHALL be escaped so the document is always well-formed XML.

#### Scenario: Metadata
- **WHEN** the ride "Hilly Loop", a `Ride` that started at 2026-11-20T15:00:00Z, is exported
- **THEN** the document has `creator="strava-tui"`, a metadata time of 2026-11-20T15:00:00Z, and one track named "Hilly Loop" with type `Ride`

#### Scenario: Name with markup characters
- **WHEN** a ride named `Tom & Jerry <3` is exported
- **THEN** the track name is written as `Tom &amp; Jerry &lt;3` and the document is well-formed

### Requirement: Track points
The track SHALL have one point (`trkpt`) for each sample of the ride's cached `latlng` stream whose latitude is between −90 and 90 and longitude between −180 and 180, both finite, in stream order, with `lat` and `lon` attributes. Invalid samples SHALL be left out. Each point SHALL have its time: the ride's UTC start time plus the sample's value in the time stream, in seconds, written in UTC to whole seconds; a sample with no time value SHALL have no time. A point SHALL have an elevation (`ele`) from the altitude stream when that sample has an altitude value, in metres.

#### Scenario: Points with time and elevation
- **WHEN** a ride that started at 2026-11-20T15:00:00Z has a sample at time offset 90 s at 51.5, −0.12 with an altitude of 32.4 m
- **THEN** its track point has `lat="51.5"`, `lon="-0.12"`, `<ele>32.4</ele>` and `<time>2026-11-20T15:01:30Z</time>`

#### Scenario: Invalid sample left out
- **WHEN** the `latlng` stream holds a `[0, 200]` sample among valid ones
- **THEN** the track has a point for each valid sample and none for that one

#### Scenario: No altitude stream
- **WHEN** the ride has `latlng` and time streams but no altitude stream
- **THEN** every point has a position and a time but no elevation

### Requirement: Sensor extensions
When a point's sample has a heart-rate or cadence value, the point SHALL carry it in the Garmin TrackPointExtension (version 1) as `hr` (beats per minute) and `cad` (revolutions per minute), whole numbers. For indoor rides (sport type `VirtualRide` or the trainer flag set) with a watts stream, a point whose sample has a power value SHALL carry it as a `power` element (watts, a whole number) in the point's extensions. Outdoor rides SHALL NOT include power, even when Strava provides estimated power. A point with none of these values SHALL have no extensions.

#### Scenario: Heart rate and cadence
- **WHEN** a sample has a heart rate of 152 and a cadence of 88
- **THEN** its point's extensions hold a TrackPointExtension with `hr` 152 and `cad` 88

#### Scenario: Indoor power
- **WHEN** an indoor virtual ride with a `latlng` stream has a sample with 245 W
- **THEN** its point's extensions include `<power>245</power>`

#### Scenario: Outdoor power left out
- **WHEN** an outdoor ride has a watts stream
- **THEN** no point has a power element

### Requirement: File name and directory
The file SHALL be written to the export directory set by `export.directory` in `config.toml`, by default `~/Downloads`, creating the directory (and its parents) if it doesn't exist. The file name SHALL be the ride's local start date (`YYYY-MM-DD`), its name and its Strava ID, joined by `-`, with the extension `.gpx`. The name part SHALL be lowercased, with accents removed, every run of characters other than ASCII letters and digits replaced by a single `-`, without leading or trailing `-`, and cut to at most 60 characters; when nothing is left, it SHALL be `ride`. Exporting a ride whose file already exists SHALL replace it. A failed write SHALL NOT leave a partial or empty file in place of the export.

#### Scenario: File name
- **WHEN** ride 1, "Hilly Loop", which started at 07:00 local time on 20 November 2026, is exported
- **THEN** the file is `2026-11-20-hilly-loop-1.gpx` in the export directory

#### Scenario: Accents and punctuation
- **WHEN** a ride named `Café Drag — 2×20'` with ID 42 is exported
- **THEN** the name part is `cafe-drag-2-20`

#### Scenario: Directory created
- **WHEN** the export directory does not exist and a ride is exported
- **THEN** the directory is created and the file is written into it

#### Scenario: Export again
- **WHEN** a ride is exported twice
- **THEN** the export directory holds one file for it, from the second export

### Requirement: Export from the local cache only
Exporting SHALL read only the local cache and SHALL NOT send any request to Strava, so it works offline. When the ride's streams are not cached yet, nothing SHALL be written, and the export SHALL say that the streams are still loading, or why they failed to load. When the streams are cached but have fewer than two valid `latlng` samples, nothing SHALL be written and the export SHALL say that the ride has no GPS track to export. When writing fails, the export SHALL say so, naming the directory and the reason.

#### Scenario: Offline
- **WHEN** the app is offline and the user exports a ride whose streams are cached
- **THEN** the file is written and no request is sent

#### Scenario: Streams not cached yet
- **WHEN** the user exports a ride while its streams are still being fetched
- **THEN** no file is written and the user is told the streams are still loading

#### Scenario: No GPS track
- **WHEN** the user exports an indoor ride whose streams have no `latlng` stream
- **THEN** no file is written and the user is told the ride has no GPS track to export

#### Scenario: Directory not writable
- **WHEN** the export directory cannot be created or written
- **THEN** no file is written and the user is told the export failed, with the directory and the reason
