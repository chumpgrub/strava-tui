# cli-shell Specification

## Purpose

Defines the `strava-tui` command line, its subcommands, and the minimal interactive terminal shell that later screens plug into.

## Requirements

### Requirement: Command and subcommands
The system SHALL provide a `strava-tui` executable with these commands: no subcommand (launch the interactive shell), `auth`, `auth status`, `logout`, `sync` (accepting `--full`), `--help`/`-h` and `--version`/`-v`. An unknown subcommand or flag SHALL print usage and exit with status 2.

#### Scenario: Help
- **WHEN** the user runs `strava-tui --help`
- **THEN** usage listing every subcommand, including `sync` and its `--full` option, is printed and the command exits 0

#### Scenario: Version
- **WHEN** the user runs `strava-tui --version`
- **THEN** the package version is printed and the command exits 0

#### Scenario: Unknown subcommand
- **WHEN** the user runs `strava-tui frobnicate`
- **THEN** usage is printed to stderr and the command exits 2

#### Scenario: Unknown flag on sync
- **WHEN** the user runs `strava-tui sync --everything`
- **THEN** usage is printed to stderr and the command exits 2

### Requirement: Interactive shell when signed in
When launched while signed in, the shell SHALL take over the terminal and show three parts:
- a header with the app name and the athlete's full name
- a main area showing the ride feed, or a ride opened from it
- a status bar

The status bar SHALL show:
- the current 15-minute and daily read rate-limit usage
- the sync state: idle, syncing (with phase and rides stored so far), paused until a given time, offline, or the last error
- when the last successful sync finished, as a relative time (for example "synced 4m ago"), or "never synced"

The athlete SHALL be read from the local store when cached, so the shell renders without waiting for the network, and SHALL be refreshed from Strava in the background. A sync SHALL start on launch.

#### Scenario: Cached athlete shown immediately
- **WHEN** the athlete is cached locally and the user launches `strava-tui`
- **THEN** the header shows the athlete's name before any network request completes

#### Scenario: First launch after sign-in
- **WHEN** no athlete is cached and the user launches `strava-tui`
- **THEN** a loading indicator is shown until the athlete is fetched and saved, then the name appears

#### Scenario: Offline launch
- **WHEN** the athlete is cached and the network is unavailable
- **THEN** the shell still renders with the cached name and cached rides, and the status bar shows an "offline" indicator

#### Scenario: Sync status shown
- **WHEN** the launch sync is running its backfill and has stored 400 rides
- **THEN** the status bar shows that a backfill is in progress with 400 rides stored, and once it finishes it shows "synced" with the time since completion

#### Scenario: Never synced
- **WHEN** no sync has ever completed and the network is unavailable
- **THEN** the status bar shows "never synced" alongside the offline indicator

### Requirement: Interactive shell when signed out
When launched without valid tokens, the shell SHALL NOT make any API requests. It SHALL show a message telling the user to run `strava-tui auth`, and SHALL still respond to the quit key.

#### Scenario: Not signed in
- **WHEN** no tokens exist and the user launches `strava-tui`
- **THEN** the shell shows instructions to run `strava-tui auth` and no HTTP request is made

### Requirement: Global keys
In the interactive shell:
- `q` and `Ctrl+C` SHALL quit and restore the terminal.
- `?` SHALL toggle a help overlay listing the global keys and the keys of the current screen. `Esc` SHALL close the overlay.
- `r` SHALL start a sync immediately, as described in `ride-sync`.

While a text input (such as search or a filter field) has focus, `q`, `?` and `r` SHALL be typed into the input rather than acting as global keys. `Ctrl+C` SHALL always quit.

#### Scenario: Quit restores terminal
- **WHEN** the user presses `q`
- **THEN** the process exits with status 0 and the terminal is restored to its prior state

#### Scenario: Help overlay
- **WHEN** the user presses `?` on the feed
- **THEN** an overlay lists the global keys and the feed's navigation, search and filter keys; pressing `?` or `Esc` again closes it

#### Scenario: Manual sync
- **WHEN** the user presses `r` and no sync is running
- **THEN** a sync starts and the status bar shows it as syncing

#### Scenario: Keys inside a text input
- **WHEN** the search input has focus and the user types `?`
- **THEN** `?` is added to the search text and the help overlay does not open

### Requirement: Clean failure output
Expected errors in any command (not signed in, invalid config, network failure, port in use, newer database version) SHALL print a single-line or short message to stderr and exit non-zero without a stack trace. Setting `STRAVA_TUI_DEBUG=1` SHALL also print stack traces.

#### Scenario: Expected error without debug
- **WHEN** `strava-tui auth status` hits an invalid config file
- **THEN** only the human-readable error is printed, with no stack trace

#### Scenario: Debug mode
- **WHEN** the same error occurs with `STRAVA_TUI_DEBUG=1`
- **THEN** the stack trace is also printed
