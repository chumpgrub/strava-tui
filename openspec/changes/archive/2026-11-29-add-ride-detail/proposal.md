## Why

Opening a ride from the feed currently shows a placeholder with a link to strava.com. Milestone 3 in PLAN.md makes the ride view useful on its own: the stats, segments, PRs, laps, splits and zones that the Strava web page shows, loaded lazily so the rate-limit budget stays healthy. The braille charts and map (milestones 4 and 5) will plug into the tab layout this change introduces.

## What Changes

- Replace the placeholder ride view with a **ride detail screen**: a header (name, date and time, sport type, bike, device) and a tab bar with six tabs, selected with `1`–`6`, `Tab` and `Shift+Tab`:
  1. **Overview:** a stats grid (distance, moving and elapsed time, elevation, avg and max speed, avg and max HR, calories, relative effort, and for indoor rides avg, normalized and max power, IF and TSS) plus the ride description.
  2. **Map** and 3. **Charts:** present in the tab bar, showing a muted note that they arrive in a later version.
  4. **Segments:** a scrollable table of segment efforts with PR (1st, 2nd and 3rd) and KOM/QOM top-10 badges.
  5. **Zones:** time in heart-rate zones for every ride, and time in power zones for indoor rides, as horizontal bars.
  6. **Laps / Splits:** the lap table, and per-km or per-mile splits (by the `units` setting), toggled with `s`.
- **Lazy detail and stream fetching:** the first time a ride is opened, fetch its detail and streams with interactive priority, cache them, and show summary stats immediately while they load. Recent rides are refreshed after a while, `r` in the ride view refetches, and offline or rate-limited loads say why.
- **Background prefetch:** after each TUI sync, prefetch detail and streams for the 20 most recent rides that lack them, with background priority, stopping when the budget is low.
- **Local ride metrics:** normalized power, intensity factor and TSS from the watts stream, time in zones from the heart-rate and watts streams, and distance splits from the distance and time streams. TSS is labelled as an estimate.
- **Athlete zones:** fetch and cache the athlete's heart-rate and power zones from Strava.
- **FTP override:** a new optional `ftp` config key, used instead of Strava's FTP for IF, TSS and power zones.
- **Storage:** a schema migration that adds cached ride detail, compressed streams, segment efforts, laps and athlete zones. All of it is removed together with its ride.

Out of scope here: route map and elevation profile on the Overview (milestones 4 and 5), the Map and Charts tabs, segment history on `Enter`, and GPX export (milestone 7).

## Capabilities

### New Capabilities
- `ride-detail`: the ride detail screen, its header, tabs, keys, and how each tab renders, including loading, missing-data and error states.
- `ride-metrics`: the locally computed ride metrics (normalized power, IF, TSS, time in zones, distance splits) and which FTP and zones they use.

### Modified Capabilities
- `ride-feed`: "Opening a ride" now opens the ride detail screen instead of the placeholder.
- `ride-sync`: adds lazy fetching of ride detail and streams, their refresh rules, background prefetch of recent rides, and refreshing athlete zones.
- `strava-api-client`: "Authenticated requests" adds the activity detail, activity streams and athlete zones endpoints.
- `local-store`: adds caching of ride detail, streams, segment efforts, laps and athlete zones, and their removal along with the ride.
- `app-config`: "TOML config file" adds the optional `ftp` key.

## Impact

- **Code:** `src/screens/RidePlaceholder.tsx` is replaced by `src/screens/RideDetail/` (one component per tab); new `src/analysis/` modules (power, zones, splits); a detail fetch and prefetch service under `src/sync/`; new client methods in `src/api/client.ts` and types in `src/api/types.ts`; migration 3 and new queries in `src/db/`; `src/config.ts` gains `ftp`; `src/app.tsx` routes to the new screen and passes ride keys to the help overlay.
- **API usage:** opening an uncached ride costs 2 read requests (detail and streams). Prefetch costs up to 40 background requests after a sync, which the 80% budget guard limits.
- **Database:** schema version 2 → 3. Older strava-tui builds will refuse to open the upgraded database, as the migrations spec already requires.
- **Dependencies:** none new. Streams are compressed with the built-in `node:zlib`.
