## Why

A ride's GPS track and sensor data are cached locally, but there is no way to get them out of the app: to load a route into a bike computer or route planner, or into another analysis tool, the athlete has to go to strava.com. PLAN.md milestone 7 calls for `e` on the ride screen to export GPX built from the cached streams. Because the streams are already cached, export can work offline and costs no API requests.

## What Changes

- **GPX builder** (`src/export/gpx.ts`): a pure function that turns a ride's summary and cached streams into a GPX 1.1 document. It has one track and one segment, with a point for each valid `latlng` sample. Each point has its time (the ride's UTC start plus the time stream's offset) and, when present, elevation from the altitude stream. Heart rate and cadence go in the Garmin `TrackPointExtension`, and power (indoor rides only, as elsewhere in the app) goes in a `<power>` extension, the way Strava's own exports do it. The track is named after the ride and carries its sport type.
- **`e` key on the ride screen:** writes the ride's GPX to the export directory and shows the saved path on screen, or says why nothing was written: the streams are still loading or failed to load, the ride has no GPS track (for example an indoor ride without one), or the file couldn't be written. Export never sends a request to Strava.
- **File name:** the ride's local date, its name made safe for a file name, and its Strava ID, for example `2026-11-20-hilly-loop-1.gpx`. Exporting the same ride again replaces the earlier file.
- **Config:** a new `export.directory` key in `config.toml`, defaulting to `~/Downloads`. A leading `~` is expanded, and the directory is created when the first export needs it.

Out of scope: a `strava-tui export` CLI command (the TUI key only, as PLAN.md describes it); other formats such as TCX or FIT; exporting several rides at once; exporting a route from the summary polyline when there is no `latlng` stream (a polyline has no times, so it would make a route but not an activity).

## Capabilities

### New Capabilities
- `gpx-export`: the GPX document built from a ride's cached streams (points, times, elevation, sensor extensions, metadata), the file name and directory, and what happens when there is nothing to export or the write fails.

### Modified Capabilities
- `ride-detail`: "Tabs and keys" adds `e` to export the ride as GPX.
- `app-config`: "TOML config file" adds the `export.directory` key.

## Impact

- **Code:** new `src/export/gpx.ts` (builder and file naming) and a small writer that resolves the directory and writes the file; `src/config.ts` gets `export.directory`; `src/screens/RideDetail/RideDetail.tsx` gets the `e` key, a one-line export message and the help entry.
- **API usage:** none. Export reads only the local cache.
- **Filesystem:** writes one `.gpx` file per export to the configured directory, creating it if needed.
- **Dependencies:** none. The XML is small and generated with string building and escaping.
