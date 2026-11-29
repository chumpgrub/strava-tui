# strava-tui — Plan

A terminal UI for browsing my Strava rides, built with **Ink** (React for the terminal).

## Goals

- Browse recent rides quickly from the terminal, with keyboard navigation.
- Drill into any ride and see roughly what the Strava web UI shows: stats, segments, PRs, laps, charts.
- Render the route as a map in the terminal.
- Track fitness, fatigue and form over time, computed locally.
- Work offline from a local cache, and stay well inside Strava's API rate limits.

## Non-goals (for now)

- Activity types other than rides.
- Writing to Strava (uploading, editing, giving kudos, commenting).
- Multiple athletes or accounts.

## Scope: what counts as a ride

Strava `sport_type` values included: `Ride`, `VirtualRide`, `GravelRide`, `MountainBikeRide`, `EBikeRide`, `EMountainBikeRide`, `Velomobile`. Everything else is filtered out at sync time.

## Data reality

| Data | Outdoor rides | Indoor (VirtualRide / trainer) |
|---|---|---|
| Heart rate | ✅ | ✅ |
| Power | ❌ (no meter) | ✅ |
| GPS / polyline | ✅ | Virtual route only (e.g. Zwift) or none |
| Segments / PRs | ✅ | Virtual segments only, if any |

Every view must handle missing power and missing GPS cleanly: hide the panel or show a muted "no data" note, never a broken chart.

## Tech stack

- **Language:** TypeScript (Node 22.13+)
- **UI:** `ink`, `@inkjs/ui`, `ink-text-input`
- **Charts and map:** a custom braille-canvas renderer (2×4 dots per cell); possibly `drawille`-style code written in-house
- **Polyline decoding:** `@mapbox/polyline`
- **Storage:** SQLite through the built-in `node:sqlite` (no native addon to compile; see `openspec/changes/add-foundation/design.md`)
- **HTTP:** native `fetch` with a thin typed Strava client
- **Build and run:** `tsx` for development, `tsup` to build a single binary-ish CLI
- **Testing:** `vitest` and `ink-testing-library`

## Authentication

1. The user creates a personal API app at <https://www.strava.com/settings/api> and puts its client ID and secret in config (or the first-run wizard asks for them).
2. `strava-tui auth` starts a temporary localhost HTTP server (e.g. `:8723/callback`), opens the browser at the Strava authorize URL with scopes `read,activity:read_all,profile:read_all`, and exchanges the returned code for tokens.
3. Tokens are stored in `~/.config/strava-tui/tokens.json` with file mode 0600. The access token is refreshed automatically when it is within 5 minutes of expiry.

## Local cache and sync

The SQLite database lives at `~/.local/share/strava-tui/strava.db`.

**Tables (first draft):**

- `activities`: summary fields from the list endpoint, plus `detail_json`, `detail_fetched_at`
- `streams`: `activity_id` and `type` (time, distance, latlng, altitude, heartrate, watts, cadence, velocity_smooth, grade_smooth) stored as compressed JSON
- `segment_efforts`: per activity, including `pr_rank` and `kom_rank`
- `laps`
- `athlete`: profile, FTP, HR zones, power zones
- `gear`
- `daily_load`: computed training load per day (cached output of the fitness calculation)
- `sync_state`: last sync cursor and rate-limit counters

**Sync strategy:**

- **Initial backfill:** page through `/athlete/activities` (200 per page) for all history. This is cheap because it is only summaries.
- **Incremental sync:** on launch and every N minutes, fetch activities `after=<latest start_date>`.
- **Lazy detail:** fetch `/activities/{id}` and `/activities/{id}/streams` the first time a ride is opened. Then prefetch details and streams for the most recent ~20 rides in the background.
- **Fitness backfill:** load calculations need HR or power streams for every ride. A background job works through older rides slowly, respecting the rate-limit budget. Until a ride has streams, its load is estimated from summary data (`average_heartrate`, `moving_time`, `weighted_average_watts`).
- **Rate limits:** parse the `X-RateLimit-Limit` and `X-RateLimit-Usage` headers on every response. Background jobs pause at about 80% of the 15-minute or daily budget, but user-initiated fetches are still allowed. Current usage is shown in the status bar.

## Screens

### 1. Ride feed (home)

A scrollable table: date · name · type icon (outdoor 🚴 / indoor 🏠) · distance · moving time · elevation · avg speed · avg HR · avg power (indoor only) · PR count · relative effort.

- `j`/`k` or `↑`/`↓` to move, `g`/`G` to jump to the top or bottom, `Enter` to open a ride
- `/` for fuzzy search by name
- `f` opens the filter panel: date range, outdoor or indoor, bike, minimum distance
- A sparkline header shows weekly distance for the last 12 weeks

### 2. Ride detail

A header with the ride name, date, bike and device, and a tab bar (`1`–`6` or `Tab`):

1. **Overview:** a stats grid (distance, moving and elapsed time, elevation, avg and max speed, avg and max HR, calories, relative effort, and for indoor rides avg, NP and max power, IF and TSS), the description, plus a small route map and elevation profile.
2. **Map:** a full-screen braille map (see below).
3. **Charts:** stacked stream charts (elevation, speed, HR, power and cadence where available) against distance or time. `h`/`l` moves a shared cursor, and a readout shows every value at that point.
4. **Segments:** a table of segment efforts with elapsed time, avg HR, avg power and PR/🏆 badges. `Enter` opens segment history: all my efforts on that segment, plotted over time.
5. **Zones:** time in HR zones (all rides) and power zones (indoor), as horizontal bars.
6. **Laps / Splits:** lap table, plus per-km or per-mile splits.

Further keys: `o` opens the ride in the browser, `e` exports GPX (generated from latlng, altitude and time streams), `Esc` goes back.

### 3. Fitness

- A chart of **Fitness (CTL)**, **Fatigue (ATL)** and **Form (TSB)** over a selectable range (6 weeks, 3 months, 1 year, all)
- A bar chart of daily load underneath, with a cursor showing the date, the rides that day, and CTL/ATL/TSB values
- Summary cards: current fitness, its 7-day change, current form with a label (Fresh / Neutral / Optimal / Overreaching), and the ramp rate
- Weekly and monthly totals: distance, time, elevation, load

### 4. Stats and gear (later)

Year-to-date totals against a goal, a calendar heatmap, and mileage per bike.

### Global

- A `?` help overlay, and `q` to quit
- A status bar showing sync status, rate-limit usage and the last sync time
- Config (`~/.config/strava-tui/config.toml`): units (metric/imperial), FTP override, max or threshold HR override, theme

## Feature deep-dive: route map

- Decode `map.polyline` (full) or `summary_polyline` as a fallback, or use the `latlng` stream for full resolution.
- Project with Web Mercator, fit to the available cells while preserving aspect ratio (terminal cells are roughly 1:2), and draw lines between points on a braille canvas.
- Colour each segment by a chosen metric (`c` cycles through none, speed, HR, power and grade) using a 5–7 step gradient. Colour is per cell, so the brightest or most recent value wins.
- Start and finish markers, plus a moving cursor synced with the Charts tab cursor.
- Zoom and pan with `+`/`-` and `H`/`J`/`K`/`L`.
- No basemap tiles. The route stands alone, which looks clean in a terminal. A possible stretch: overlay faint outlines from cached OpenStreetMap data.
- Indoor rides without GPS show "Indoor ride — no route" instead.

## Feature deep-dive: fitness trend

Strava's API doesn't provide fitness, fatigue or form, so they are **computed locally**, and the UI labels them as estimates.

**Per-ride load (TSS-equivalent):**

- **Indoor rides with power:** standard TSS = `(duration_s × NP × IF) / (FTP × 3600) × 100`, with NP from a 30-second rolling average of the watts stream. FTP comes from the Strava athlete profile or a config override.
- **Rides with HR only:** **hrTSS**, computed from time in HR zones relative to lactate threshold HR (LTHR), or from TRIMP scaled to TSS. LTHR comes from config, or is estimated from Strava HR zones.
- **Fallback without streams:** estimate from `average_heartrate` and `moving_time`, flagged as low confidence.
- Store the method used for each ride so the numbers can be audited.

**Trend:**

- `CTL_today = CTL_yesterday + (load − CTL_yesterday) / 42`
- `ATL_today = ATL_yesterday + (load − ATL_yesterday) / 7`
- `TSB = CTL_yesterday − ATL_yesterday`
- Recompute from the first changed day forward whenever a ride's load changes, for example when its streams arrive or FTP changes.

**Open question:** mixing power-based and HR-based TSS isn't perfectly consistent. Possible fixes are to calibrate hrTSS against indoor rides that have both power and HR, or to offer a toggle for an "HR-only" load model.

## Project structure

```
src/
  cli.tsx              # entry: subcommands (auth, sync, default = TUI)
  app.tsx              # router / screen stack, global keys
  api/
    client.ts          # fetch wrapper, auth refresh, rate-limit tracking
    types.ts           # Strava API types
    oauth.ts           # localhost callback flow
  db/
    schema.sql
    repo.ts            # typed queries
  sync/
    sync.ts            # incremental + backfill jobs, budget-aware queue
  analysis/
    power.ts           # NP, IF, TSS, power curve
    hr.ts              # zones, hrTSS, TRIMP
    fitness.ts         # CTL/ATL/TSB
  render/
    braille.ts         # braille canvas
    map.ts             # projection + route drawing
    chart.ts           # line/area/bar charts
  screens/
    Feed.tsx
    RideDetail/        # tabs as components
    Fitness.tsx
    Help.tsx
  components/          # Table, Tabs, StatusBar, StatGrid, Sparkline
  config.ts
```

## Milestones

1. **Foundation:** project scaffolding, config, OAuth flow, typed API client with rate-limit tracking, SQLite schema.
2. **Feed:** initial backfill and incremental sync, ride feed with navigation, search and filters, status bar.
3. **Ride detail (stats):** overview, segments with PR badges, laps and splits, zones; lazy detail and stream fetching.
4. **Braille renderer and charts:** canvas, stream charts with a synced cursor, elevation profile.
5. **Map:** polyline projection, coloured routes, zoom and pan, cursor synced with the charts.
6. **Fitness:** load calculation (power and HR), background stream backfill, CTL/ATL/TSB screen.
7. **Polish:** help overlay, GPX export, open in browser, imperial units, themes, segment history, tests.
8. **Later:** stats and gear screen, calendar heatmap, compare two rides, power curve.

## Open questions

- Is FTP set accurately in Strava, or should the first-run wizard ask for it (and for LTHR)?
- What should the default time window for the feed be: everything, or the last 90 days with older rides on demand?
- Should the indoor or outdoor distinction be based only on `sport_type === VirtualRide` and `trainer: true`, or also on other heuristics?
- Should the app ship as an npm global package (`npx strava-tui`) or as a compiled single binary (e.g. bun compile)?
