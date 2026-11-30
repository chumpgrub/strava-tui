## Context

The ride screen already reads a ride's cached streams lazily through `useRideDetail` (`stream(type)`, `data.streamsFetchedAt`, `loading`, `status.error`). The route-map spec defines a valid `latlng` point, and `isIndoor` in `src/ride.ts` decides where power is shown. `loadConfig` takes `{ file, env }` and doesn't know the home directory; `resolvePaths` does, from `ServiceDeps.home` (tests pass a temp home). The `o` key is the only side-effecting key on the ride screen today, and it gives no feedback. See proposal.md for why, and the specs for the required behaviour.

## Goals / Non-Goals

**Goals:**
- The GPX builder and the file naming are pure functions in `src/export/gpx.ts`, tested without Ink or the filesystem.
- Export works with exactly what the ride screen already has cached; it adds no fetch path and never waits for one.
- A failed write never leaves a half-written `.gpx` behind.

**Non-Goals:**
- No schema validation of the output beyond well-formed XML and the elements the specs name.
- No streaming writer: a long ride is about 20,000 points (roughly 3 MB of XML), which fits comfortably in memory.

## Decisions

### Builder

`buildGpx({ ride, stream }) → { xml, points } | { error: "no_track" }` takes the ride summary (name, sport type, UTC start, indoor flag) and the same stream getter the ride screen uses. It walks the `latlng` stream once, keeps valid samples by the route-map rule (re-exported from `render/map.ts` rather than copied, so the two can't drift), and builds the document from string parts with one `escapeXml` helper for text and attribute values. Fewer than two valid samples returns `no_track`, matching the route map's "no route".

Number formatting: `lat`/`lon` as Strava gives them (`String(n)`), elevation to one decimal place, `hr`, `cad` and `power` rounded to whole numbers. Times are `new Date(startMs + t * 1000)` written with `toISOString()` trimmed to whole seconds.

Namespaces: the default GPX 1.1 namespace and `gpxtpx` for `http://www.garmin.com/xmlschemas/TrackPointExtension/v1`. Power is an un-namespaced `<power>` inside `<extensions>`, the way Strava's own exports write it, which Strava, Garmin Connect and GoldenCheetah all read. *Alternative:* Garmin's `PowerExtension` namespace. Rejected: fewer tools read it, and Strava's export is the format users are most likely to round-trip.

### File naming and writing

`gpxFileName(ride) → string` builds `YYYY-MM-DD-<slug>-<id>.gpx` from `start_date_local` (read with `parseLocalDate`, not a timezone conversion). The slug uses `normalize("NFD")`, strips combining marks, lowercases, and collapses runs of other characters to `-`.

`writeGpx(dir, name, xml)` (in `src/export/write.ts`) runs `mkdirSync(dir, { recursive: true })`, writes `<name>.<pid>.tmp` in the same directory, then `renameSync` over the target, so a reader never sees a partial file and a re-export replaces the old one atomically. On any error it removes the temp file (ignoring failures) and rethrows. It's synchronous: the write is small and happens on a key press, and keeping it synchronous avoids a "saving…" state.

### Config

`loadConfig` gains an optional `home` (default `os.homedir()`), passed from `createServices` the same way `resolvePaths` gets it, so tests resolve `~` to their temp home. `export.directory` is validated as a non-empty string that is absolute or starts with `~`; `~` and `~/…` are expanded and the result is normalised with `path.resolve`. `Config.export.directory` always holds an absolute path. *Alternative:* allowing relative paths, resolved against the launch directory. Rejected: the same config would then write to different places depending on where `strava-tui` was started.

### Ride screen

`RideDetail` gets an `exportMessage: { kind: "ok" | "error"; text } | null` state, shown on one line between the tab bar and the tab body, and an `e` branch in its existing `useInput`. The first thing that handler does is clear the message when the key isn't `e`, so any other key press removes it. The `e` branch decides from what's cached:

1. `data.streamsFetchedAt === null`: "still loading" while `loading`, otherwise the `failureReason` of `status.error` (shared with the tabs' `pending` messages).
2. `buildGpx` returns `no_track`: "This ride has no GPS track to export."
3. Otherwise `writeGpx` into `config.export.directory`; success shows the path with the home directory shortened to `~`; a thrown error shows the directory and the error's message.

The screen's height budget gives the message row only while it's shown, so tab bodies lose one row while the message is up rather than the layout shifting below the screen. `RIDE_KEYS` gains `["e", "export GPX"]`.

## Risks / Trade-offs

- **[Strava's cached `latlng` is lower resolution than the original upload]** Streams from the API are Strava's processed samples, not the device file. → This is the data the app has; the proposal frames export as getting cached data out, not recovering originals.
- **[Pauses appear as time gaps in one segment]** Some tools split segments at pauses. → One `trkseg` matches Strava's own export; consumers already handle gaps in time.
- **[Large rides block the UI briefly]** Building about 3 MB of XML and writing it synchronously can take tens of milliseconds. → Acceptable for an explicit key press; there's no background loop involved.
- **[Indoor virtual rides carry made-up coordinates]** Zwift rides have a `latlng` stream in a virtual world. → They export like any other ride, with power, which is what Zwift's and Strava's exports do too.

## Migration Plan

No data migration. Existing `config.toml` files without `export.directory` get the `~/Downloads` default. Rollback is reverting the change; exported files stay where they were written.
