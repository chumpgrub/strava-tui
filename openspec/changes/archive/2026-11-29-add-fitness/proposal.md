## Why

Strava's API doesn't provide fitness, fatigue or form, and the app can now show a single ride in depth but can't say how training is trending. Milestone 6 in PLAN.md computes a training load for every ride locally and turns it into a fitness (CTL), fatigue (ATL) and form (TSB) trend, so the athlete can see whether they are building, holding or overreaching. Most rides only have a load once their streams are cached, so this milestone also backfills streams for the whole history in the background, within the rate-limit budget.

## What Changes

- **Ride load** (`src/analysis/load.ts`): a training load for each ride, with the method recorded. Indoor rides with a watts stream and a known FTP use power TSS, as already defined in `ride-metrics`. Other rides with a heartrate stream use hrTSS: each second of riding earns load at a rate set by its heart rate relative to lactate threshold heart rate (LTHR). Rides without streams, or without a heartrate stream, are estimated from their average heart rate and moving time and flagged as low confidence. Rides with none of these have no load.
- **Effective LTHR:** the `lthr` config key, otherwise an estimate from the athlete's Strava heart-rate zones (the bottom of zone 4), otherwise 89 % of the `max_hr` config key. The source is shown, so an estimated LTHR is never presented as measured.
- **Config:** new `lthr` and `max_hr` keys (beats per minute).
- **Cached loads:** each ride's load, method and the inputs it was computed from (FTP, LTHR, whether streams were cached) are stored in SQLite, so the Fitness screen opens quickly and only rides whose inputs changed are recomputed.
- **Fitness trend** (`src/analysis/fitness.ts`): daily load summed by the ride's local date, then `CTL = CTL₋₁ + (load − CTL₋₁) / 42`, `ATL = ATL₋₁ + (load − ATL₋₁) / 7` and `TSB = CTL₋₁ − ATL₋₁`, from the first ride to today. A form label (Fresh, Neutral, Optimal, Overreaching), the 7-day change in CTL and the ramp rate (the average weekly change in CTL over the last 28 days) are derived from it. The trend is recomputed whenever a ride's load changes, for example when its streams arrive or FTP changes.
- **Fitness screen:** opened with `F` from the feed, closed with `Esc`. It shows summary cards (fitness and its 7-day change, fatigue, form with its label, ramp rate), a braille chart of fitness and fatigue, a form chart, and a daily load chart with a cursor. The readout at the cursor shows the date, that day's rides with their load and method, and the CTL, ATL and TSB values. `1`–`4` choose the range (6 weeks, 3 months, 1 year, all) and `w` switches the totals table between weekly and monthly (distance, time, elevation, load). Every computed number is labelled as an estimate.
- **Background stream backfill:** after the recent-ride prefetch, the TUI fetches streams (not detail) for every remaining ride that lacks them, newest first, one at a time with background priority. It stops when the budget runs low and resumes once the window resets. The `sync` command doesn't backfill streams.
- **Charts:** `plotChart` gains several series on one canvas sharing a y range, for fitness and fatigue on one chart.

Out of scope: calibrating hrTSS against power TSS, or an HR-only load toggle (the method is shown per ride instead, as PLAN.md's open question allows); a first-run wizard for FTP and LTHR; the stats and gear screen (milestone 8); themes (milestone 7).

## Capabilities

### New Capabilities
- `fitness-trend`: daily load, the CTL, ATL and TSB recursions, the form label, ramp rate, period totals, and when the trend is recomputed. Pure computation, no UI.
- `fitness-screen`: the Fitness screen: how it opens, its layout, summary cards, charts, cursor and readout, range and totals keys, estimate labelling, and missing-data states.

### Modified Capabilities
- `ride-metrics`: adds "Effective LTHR" and "Ride load" (method precedence, hrTSS, the low-confidence estimate, no load).
- `app-config`: "TOML config file" adds the `lthr` and `max_hr` keys and their ranges.
- `local-store`: adds "Cached ride load" and "Rides lacking streams".
- `ride-sync`: adds "Background stream backfill".
- `ride-feed`: "Keyboard navigation" adds `F` to open the Fitness screen.

## Impact

- **Code:** new `src/analysis/load.ts` and `src/analysis/fitness.ts`; new `src/screens/Fitness/` (screen, chart data, totals); `src/render/chart.ts` gets multi-series line charts; `src/config.ts` gets `lthr` and `max_hr`; `src/db/repo.ts` and a new migration get the `ride_loads` table and the rides-lacking-streams query; `src/sync/detail.ts` gets streams-only loading and the backfill loop, started from `src/services.ts`; `src/app.tsx` gets the `fitness` screen kind; `src/screens/Feed.tsx` gets the `F` key and help entry.
- **API usage:** one streams request per ride lacking streams, in the background. A history of 1,500 rides takes about 1,500 requests, so with the background budget at 80 % of the daily limit it completes over two or three days. Interactive requests are unaffected.
- **Database:** a new migration adds the `ride_loads` table. Existing data is kept; loads are computed on first use.
- **Dependencies:** none.
- **Performance:** computing a ride's load decompresses its streams. Loads are cached and recomputed only when their inputs change, so the first open of the Fitness screen after a large backfill does most of the work, and later opens read cached values.
