## 1. Config

- [x] 1.1 `src/config.ts`: `export.directory` (a non-empty string, absolute or starting with `~`), with `~` / `~/…` expanded against a new optional `home` option and the result made absolute; `Config.export.directory` defaults to `<home>/Downloads`; pass `home` from `createServices`
- [x] 1.2 Config tests: `~/rides/gpx` applied, the `~/Downloads` default, a relative path rejected with the key, file path and expected form, and a non-string rejected

## 2. GPX builder

- [x] 2.1 Export the valid-`latlng` check from `src/render/map.ts` so the builder and the route map share one rule
- [x] 2.2 `src/export/gpx.ts` `buildGpx({ ride, stream })`: GPX 1.1 with `creator="strava-tui"`, metadata time, one `trk` (name, sport type) and one `trkseg`; a `trkpt` per valid `latlng` sample with `ele` and UTC `time`; XML escaping; `no_track` under two valid samples
- [x] 2.3 Sensor extensions: `gpxtpx:TrackPointExtension` with `hr` and `cad`, and `<power>` for indoor rides only; no `extensions` element on a point without values
- [x] 2.4 `gpxFileName(ride)`: `YYYY-MM-DD-<slug>-<id>.gpx` from the local start date, with the slug rules (accents removed, runs collapsed, trimmed, at most 60 characters, `ride` when empty)
- [x] 2.5 Builder tests: metadata, the `Tom & Jerry <3` name, the 90 s point (`lat`, `lon`, `ele` 32.4, `15:01:30Z`), the invalid `[0, 200]` sample, no altitude stream, `hr`/`cad`, indoor power, outdoor power left out, no track, and the file names (`2026-11-20-hilly-loop-1.gpx`, `cafe-drag-2-20`, an all-symbol name); the output parses as XML

## 3. Writing the file

- [x] 3.1 `src/export/write.ts` `writeGpx(dir, name, xml)`: create the directory recursively, write a temp file in it and rename it over the target, removing the temp file on failure
- [x] 3.2 Write tests: the directory is created, a second export replaces the first (one file), and a failed write (directory path under a regular file) throws and leaves no file

## 4. Ride screen

- [x] 4.1 `RideDetail`: the `e` key in the existing `useInput` — streams not cached (still loading, or the failure reason), no GPS track, or write to `config.export.directory` — and the one-line message below the tab bar with the path shortened to `~`; any other key clears it; height budget gives the message its row while shown
- [x] 4.2 `RIDE_KEYS` lists `e`

## 5. Tests and checks

- [x] 5.1 Ride screen tests (ink-testing-library, temp home): `e` writes `~/Downloads/2026-11-20-hilly-loop-1.gpx` and shows the path; offline export sends no request; still loading; an indoor ride without `latlng` says no GPS track; an unwritable `export.directory` shows the directory and reason; `3` after an export clears the message; help lists `e`
- [x] 5.2 Run `npm test`, typecheck and the build
- [x] 5.3 Run `openspec validate add-gpx-export --strict`
