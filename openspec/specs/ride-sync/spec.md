# ride-sync Specification

## Purpose

Keeps the local store's ride summaries in step with the athlete's Strava history: a resumable full-history backfill, cheap incremental updates, reconciliation of deletions, and rate-limit-aware scheduling, available both inside the TUI and as the `strava-tui sync` command.

## Requirements

### Requirement: Resumable full-history backfill
When the backfill has never completed, a sync SHALL page backwards through the athlete's activities from newest to oldest, requesting 200 per page. Each page's request is bounded by the start time of the oldest activity (of any sport type) in the previous page. Each page's rides SHALL be saved before the next page is requested, and the paging position SHALL be persisted after each page, so an interrupted backfill resumes from the last saved position rather than from the start. The backfill SHALL be marked complete when Strava returns a page with fewer than 200 activities, including an empty page.

#### Scenario: First-run backfill
- **WHEN** the cache is empty and the athlete has 450 activities on Strava, 300 of them rides
- **THEN** three pages are requested, the 300 rides are stored, and the backfill is recorded as complete

#### Scenario: Paging ignores sport filter
- **WHEN** a backfill page's oldest activity is a Run
- **THEN** the next page is requested with `before` set to that Run's start time, so no rides older than it are skipped

#### Scenario: Interrupted backfill resumes
- **WHEN** a backfill stops after page 2 of 10 because of a network error or the app exiting, and a sync later runs again
- **THEN** the next request continues from page 2's oldest activity, and pages 1–2 are not requested again

### Requirement: Incremental sync with overlap
Once the backfill is complete, a sync SHALL fetch every activity whose start time is after the most recent cached ride's start time minus 7 days, paging until a page returns fewer than 200 activities. When nothing is cached, the window starts at the beginning of history. Rides returned SHALL be upserted, so edits made on Strava to rides in the window (name, gear, stats) are picked up.

#### Scenario: New ride picked up
- **WHEN** the latest cached ride started on 20 Nov and a ride from 27 Nov exists on Strava
- **THEN** a sync requests activities after 13 Nov and stores the 27 Nov ride

#### Scenario: Late upload caught by overlap
- **WHEN** a ride that started on 25 Nov is uploaded after a 26 Nov ride was already synced
- **THEN** the next incremental sync stores the 25 Nov ride

#### Scenario: Rename picked up
- **WHEN** a ride from 3 days ago is renamed on Strava
- **THEN** after the next sync, the cached ride has the new name

### Requirement: Deletion reconciliation
After an incremental sync has fetched every page of its window successfully, any cached ride whose start time falls inside that window but which Strava did not return SHALL be removed from the cache. A full sync SHALL do the same across all of history. When any page in the window fails, no rides SHALL be removed.

#### Scenario: Ride deleted on Strava
- **WHEN** a ride from 2 days ago is cached but no longer returned by Strava
- **THEN** after the next successful incremental sync, it is no longer in the cache

#### Scenario: Ride changed to another sport
- **WHEN** a cached ride from yesterday is changed to sport type `Walk` on Strava
- **THEN** after the next successful incremental sync, it is no longer in the cache

#### Scenario: Partial failure keeps data
- **WHEN** page 1 of an incremental window succeeds and page 2 fails with a network error
- **THEN** no cached rides are removed

### Requirement: Full resync
A full sync SHALL re-fetch the athlete's entire history from newest to oldest, upsert every ride, and then reconcile deletions across all of history. Rides already cached SHALL remain visible throughout. A full sync interrupted part-way SHALL NOT remove any rides, and the next full sync SHALL start again from the newest activity. When Strava returns no activities at all while rides are cached, a full sync SHALL NOT remove any rides.

#### Scenario: Old deleted ride removed
- **WHEN** a ride from 2019 was deleted on Strava and the user runs `strava-tui sync --full`
- **THEN** after the sync completes, that ride is no longer cached

#### Scenario: Empty response guard
- **WHEN** 800 rides are cached and Strava's first full-sync page is empty
- **THEN** no rides are removed

### Requirement: Sync priority and budget
A sync started by the user (the `sync` command, the `r` key, or launching the TUI) SHALL send its requests with `interactive` priority, except for backfill pages, which SHALL always use `background` priority inside the TUI. Interval-triggered syncs SHALL use `background` priority. When a background request is refused because the budget is exhausted, the sync SHALL pause without losing progress and resume automatically once the 15-minute or daily window resets. When Strava responds with HTTP 429, the sync SHALL stop and report the reset time.

#### Scenario: Backfill pauses near the limit
- **WHEN** the TUI is backfilling and the 15-minute read usage reaches 80/100 at 10:07
- **THEN** the backfill pauses, the status shows it is paused until 10:15, and it resumes from the saved position after 10:15 without user action

#### Scenario: Manual sync near the limit
- **WHEN** the 15-minute read usage is 85/100 and the user presses `r`
- **THEN** the incremental sync requests are still sent

### Requirement: Sync triggers in the TUI
When signed in, the TUI SHALL start a sync on launch, after the cached feed has rendered. While it stays open, it SHALL start another sync every `sync.interval_minutes` minutes, measured from the end of the previous sync. It SHALL also start one when the user presses `r`. When the interval is `0`, no timer-based syncs SHALL run. A signed-out TUI SHALL NOT sync.

#### Scenario: Interval sync
- **WHEN** `sync.interval_minutes = 15`, and the launch sync finished at 10:00 with the TUI still open
- **THEN** another sync starts at about 10:15 without user action

#### Scenario: Signed out
- **WHEN** the TUI is launched with no tokens
- **THEN** no sync runs, either on launch or on a timer

### Requirement: One sync at a time
Within one process, at most one sync SHALL run at a time. A sync triggered while another is running SHALL NOT start a second run. If the trigger was a full sync or a user-initiated sync and the running one is a background interval sync, the request SHALL be queued to run as soon as the current one finishes.

#### Scenario: Repeated r presses
- **WHEN** the user presses `r` three times while a sync is running
- **THEN** no more than one additional sync runs after the current one

### Requirement: Bike names refreshed with sync
Each sync SHALL use the athlete profile fetched by the shell or sync command to refresh the cached list of the athlete's bikes (ID, name, and retired flag), so the feed can show bike names. A ride whose gear is not in that list SHALL keep its gear ID, and the feed SHALL treat it as an unnamed bike.

#### Scenario: Bike renamed
- **WHEN** the athlete renames a bike on Strava and the shell starts
- **THEN** the cached bike has the new name

### Requirement: Sync progress and outcome reporting
A sync SHALL report its progress as it runs: its phase (backfill, incremental, or full), pages fetched and rides stored so far. When it finishes, it SHALL report its outcome: the counts of new, updated and removed rides, plus the completion time, which is persisted as the last successful sync time. A sync that fails SHALL report the error kind and SHALL NOT update the last successful sync time.

#### Scenario: Outcome counts
- **WHEN** a sync stores 2 rides not previously cached, re-saves 5 that were, and removes 1
- **THEN** the outcome reports 2 new, 5 updated and 1 removed, and the last successful sync time is updated

#### Scenario: Failure leaves last sync time
- **WHEN** a sync fails with a network error
- **THEN** the last successful sync time is unchanged and the failure is reported as `network`

### Requirement: The sync command
`strava-tui sync` SHALL run one sync and exit: it resumes or completes the backfill if needed, then runs an incremental sync. `strava-tui sync --full` SHALL run a full resync. The command SHALL print one progress line per fetched page and a final summary line with the new, updated and removed counts and the total rides cached. It SHALL exit 0 on success, 1 when not signed in (with the instruction to run `strava-tui auth`), and 1 on any other sync failure with a short message. On HTTP 429 the message SHALL include the reset time. When stdout is not a TTY, the output SHALL contain no spinners or terminal control sequences.

#### Scenario: Successful command
- **WHEN** the user runs `strava-tui sync` and 3 new rides are found
- **THEN** a summary like "3 new, 0 updated, 0 removed · 1,204 rides cached" is printed and the command exits 0

#### Scenario: Not signed in
- **WHEN** no tokens exist and the user runs `strava-tui sync`
- **THEN** no HTTP request is made, the message tells the user to run `strava-tui auth`, and the command exits 1

#### Scenario: Rate limited
- **WHEN** Strava responds with HTTP 429 at 10:07 during `strava-tui sync`
- **THEN** the command exits 1 with a message saying the rate limit resets at 10:15, and the backfill position reached so far is kept

#### Scenario: Piped output
- **WHEN** the user runs `strava-tui sync | cat`
- **THEN** the output is plain lines with no ANSI escape sequences

### Requirement: Lazy ride detail fetch
When a ride is opened and its detail or streams are not cached, the system SHALL fetch the ride's detail (including all segment efforts) and its streams (time, distance, latlng, altitude, heartrate, watts, cadence, velocity_smooth and grade_smooth) with `interactive` priority, and SHALL cache them before they are shown. When Strava has no streams for a ride, the system SHALL record that the streams were fetched, so they are not requested again. At most one fetch per ride SHALL be in flight at a time; opening a ride that is already being fetched SHALL wait for that fetch rather than start another. When the detail request fails with not found, the ride SHALL be removed from the cache.

#### Scenario: First open costs two requests
- **WHEN** a ride with no cached detail is opened
- **THEN** exactly one detail request and one streams request are sent, both with interactive priority

#### Scenario: Second open is free
- **WHEN** a ride whose detail and streams were cached yesterday, and which started more than 7 days ago, is opened
- **THEN** no request is sent for it

#### Scenario: Manual activity without streams
- **WHEN** a ride entered manually on Strava has no streams
- **THEN** the empty result is cached, and reopening the ride sends no streams request

#### Scenario: Open during prefetch
- **WHEN** the background prefetch is fetching ride 42 and the user opens ride 42
- **THEN** no second request is sent, and the screen shows the detail once the prefetch's request completes

### Requirement: Ride detail refresh
Cached detail for a ride that started within the last 7 days SHALL be refetched in the background when the ride is opened and the cached detail is more than 1 hour old, so late segment matching and edits are picked up. The cached detail SHALL stay visible until the refreshed detail replaces it. Pressing `r` in the ride detail screen SHALL refetch that ride's detail and streams with `interactive` priority regardless of age. A failed refresh SHALL keep the cached detail.

#### Scenario: Recent ride refreshed
- **WHEN** a ride from yesterday was cached 3 hours ago and is opened
- **THEN** the cached detail is shown at once and a refetch is sent

#### Scenario: Old ride not refreshed
- **WHEN** a ride from last month was cached 3 hours ago and is opened
- **THEN** no request is sent

#### Scenario: Refresh fails offline
- **WHEN** a refresh is attempted and the network is unavailable
- **THEN** the cached detail stays on screen

### Requirement: Background prefetch of recent rides
After each sync in the TUI completes successfully, the system SHALL fetch the detail and streams of the 20 most recent cached rides that lack them, newest first, one ride at a time, with `background` priority. When a request is refused with `budget_exhausted` or fails with `rate_limited`, the prefetch SHALL stop and SHALL resume after the next successful sync. Prefetch failures SHALL NOT be shown as sync errors. The `strava-tui sync` command SHALL NOT prefetch.

#### Scenario: Prefetch after sync
- **WHEN** a TUI sync completes and 5 of the 20 most recent rides have no cached detail
- **THEN** detail and streams are fetched for those 5 rides with background priority

#### Scenario: Prefetch stops near the limit
- **WHEN** the prefetch is running and the 15-minute read usage reaches 80%
- **THEN** no further prefetch requests are sent until after the next successful sync

### Requirement: Athlete zones refresh
Whenever the TUI refreshes the athlete from Strava, the system SHALL also fetch the athlete's heart-rate and power zones and cache them. When the fetch fails, the cached zones SHALL continue to be used.

#### Scenario: Zones cached
- **WHEN** the TUI launches online
- **THEN** the athlete's zones are fetched and saved, and are available offline on the next launch

### Requirement: Background stream backfill
After the background prefetch of recent rides finishes in the TUI, the system SHALL fetch the streams, without the detail, of every cached ride that lacks them, newest first, one ride at a time, with `background` priority. A ride whose streams Strava doesn't have (HTTP 404, as for manual activities) SHALL be recorded as having empty streams, so it isn't requested again. When a request is refused with `budget_exhausted` or fails with `rate_limited`, the backfill SHALL stop and SHALL resume automatically once the rate-limit window that ran out resets, without user action. When a request fails because the app is offline or not signed in, the backfill SHALL stop and resume after the next successful sync. Other failures SHALL skip that ride for the rest of the session and continue with the next. Streams fetched by the backfill SHALL be saved as if the ride had been opened, so the ride screen doesn't fetch them again. Backfill failures SHALL NOT be shown as sync errors. At most one backfill SHALL run at a time, and opening a ride SHALL fetch that ride's data with `interactive` priority while the backfill runs. The `strava-tui sync` command SHALL NOT backfill streams.

#### Scenario: Backfill after prefetch
- **WHEN** a TUI sync completes, the 20 most recent rides are already cached in full, and 300 older rides lack streams
- **THEN** streams are fetched for those 300 rides, newest first, with background priority and without fetching their detail

#### Scenario: Paused near the limit
- **WHEN** the backfill is running and the daily read usage reaches 80 %
- **THEN** no further backfill requests are sent until the daily window resets, after which the backfill continues from the newest ride still lacking streams

#### Scenario: Manual activity
- **WHEN** the backfill requests streams for a manual activity and Strava answers 404
- **THEN** the ride is recorded as having no streams and is not requested again

#### Scenario: Opening a ride during the backfill
- **WHEN** the backfill is running and the user opens a ride that lacks detail
- **THEN** that ride's detail and streams are fetched with interactive priority

#### Scenario: Sync command
- **WHEN** the user runs `strava-tui sync`
- **THEN** no streams are backfilled

### Requirement: Background detail backfill
When the background stream backfill in the TUI has no rides left to fetch, the system SHALL fetch the detail (with its segment efforts and laps), without the streams, of every cached ride that has no cached detail, newest first, one ride at a time, with `background` priority. It SHALL follow the same rules as the stream backfill:
- when a request is refused with `budget_exhausted` or fails with `rate_limited`, it SHALL stop and SHALL resume automatically once the rate-limit window that ran out resets
- when a request fails because the app is offline or not signed in, it SHALL stop and resume after the next successful sync
- other failures SHALL skip that ride for the rest of the session
- a ride Strava answers 404 for SHALL be removed, as when the ride is opened

Detail fetched by the backfill SHALL be saved as if the ride had been opened. Backfill failures SHALL NOT be shown as sync errors. The stream and detail backfills together SHALL run at most one request at a time, and opening a ride SHALL fetch that ride's data with `interactive` priority while they run. The `strava-tui sync` command SHALL NOT backfill detail.

#### Scenario: Detail after streams
- **WHEN** a TUI sync completes, every cached ride has its streams, and 300 older rides have no detail
- **THEN** detail is fetched for those 300 rides, newest first, with background priority and without fetching their streams

#### Scenario: Streams first
- **WHEN** 50 rides lack streams and 300 lack detail
- **THEN** no detail is fetched by the backfill until all 50 rides have their streams

#### Scenario: Paused near the limit
- **WHEN** the detail backfill is running and the daily read usage reaches 80 %
- **THEN** no further backfill requests are sent until the daily window resets, after which the backfill continues from the newest ride still lacking detail

#### Scenario: Deleted on Strava
- **WHEN** the detail backfill requests a ride that Strava answers 404 for
- **THEN** the ride is removed from the cache and the feed, and the backfill continues with the next ride

#### Scenario: Sync command
- **WHEN** the user runs `strava-tui sync`
- **THEN** no detail is backfilled
