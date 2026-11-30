# app-config Specification

## Purpose

Defines where strava-tui keeps its configuration and data on disk, the config file format, how environment variables override it, and how invalid configuration is reported.

## Requirements

### Requirement: XDG-aware locations
The system SHALL store configuration and credentials under `$XDG_CONFIG_HOME/strava-tui/` and data under `$XDG_DATA_HOME/strava-tui/`. When those variables are unset or empty, it SHALL fall back to `~/.config/strava-tui/` and `~/.local/share/strava-tui/`. The system SHALL create these directories on first use, with permissions limited to the current user (0700).

#### Scenario: Default locations
- **WHEN** neither `XDG_CONFIG_HOME` nor `XDG_DATA_HOME` is set
- **THEN** the config file is read from `~/.config/strava-tui/config.toml` and the database is created under `~/.local/share/strava-tui/`

#### Scenario: XDG overrides
- **WHEN** `XDG_CONFIG_HOME=/tmp/cfg` and `XDG_DATA_HOME=/tmp/data` are set
- **THEN** the config file is read from `/tmp/cfg/strava-tui/config.toml` and the database is created under `/tmp/data/strava-tui/`

#### Scenario: Directories created on first run
- **WHEN** the config and data directories do not exist and any command runs
- **THEN** both directories are created with mode 0700

### Requirement: TOML config file
The system SHALL read an optional TOML config file named `config.toml` in the config directory. It SHALL support at least these keys:

| Key | Type | Default |
|---|---|---|
| `strava.client_id` | string or integer | none |
| `strava.client_secret` | string | none |
| `strava.redirect_port` | integer | 8723 |
| `units` | `"metric"` or `"imperial"` | `"metric"` |
| `sync.interval_minutes` | integer: `0`, or 5 to 1440 | 15 |
| `ftp` | integer, 50 to 1000 (watts) | none (use Strava's FTP) |
| `lthr` | integer, 100 to 220 (bpm) | none (estimate it) |
| `max_hr` | integer, 120 to 230 (bpm) | none |
| `export.directory` | string: an absolute path, or one starting with `~` | `~/Downloads` |

A `sync.interval_minutes` of `0` SHALL turn off interval syncing in the TUI. When `ftp` is set, it SHALL override the athlete's FTP from Strava, as described in `ride-metrics`. When `lthr` is set, it SHALL be used as the lactate threshold heart rate, and `max_hr` SHALL be used to estimate it otherwise, as described in `ride-metrics`. A leading `~` in `export.directory` SHALL be expanded to the user's home directory; GPX exports are written there, as described in `gpx-export`. A missing config file SHALL NOT be an error; defaults apply.

#### Scenario: Config file absent
- **WHEN** no `config.toml` exists
- **THEN** the app starts with default values, including a 15-minute sync interval and no FTP, LTHR or max HR override, and reports Strava client credentials as not configured only when an operation needs them

#### Scenario: Config values applied
- **WHEN** `config.toml` sets `units = "imperial"`, `strava.redirect_port = 9000`, `sync.interval_minutes = 30`, `ftp = 255`, `lthr = 168` and `max_hr = 188`
- **THEN** the loaded configuration has units `imperial`, redirect port 9000, a 30-minute sync interval, an FTP override of 255 W, an LTHR of 168 bpm and a max HR of 188 bpm

#### Scenario: Interval disabled
- **WHEN** `config.toml` sets `sync.interval_minutes = 0`
- **THEN** the TUI syncs on launch and on `r`, but never on a timer

#### Scenario: Interval out of range
- **WHEN** `config.toml` sets `sync.interval_minutes = 2`
- **THEN** the command exits non-zero with a message that names `sync.interval_minutes`, the config file path, and the allowed values (0, or 5 to 1440)

#### Scenario: FTP out of range
- **WHEN** `config.toml` sets `ftp = 20`
- **THEN** the command exits non-zero with a message that names `ftp`, the config file path, and the allowed range (50 to 1000)

#### Scenario: LTHR out of range
- **WHEN** `config.toml` sets `lthr = 60`
- **THEN** the command exits non-zero with a message that names `lthr`, the config file path, and the allowed range (100 to 220)

#### Scenario: Max HR not an integer
- **WHEN** `config.toml` sets `max_hr = "high"`
- **THEN** the command exits non-zero with a message that names `max_hr`, the config file path, and the allowed range (120 to 230)

#### Scenario: Export directory applied
- **WHEN** `config.toml` sets `export.directory = "~/rides/gpx"` and the home directory is `/home/ada`
- **THEN** the loaded configuration has an export directory of `/home/ada/rides/gpx`

#### Scenario: Export directory default
- **WHEN** `config.toml` doesn't set `export.directory` and the home directory is `/home/ada`
- **THEN** the export directory is `/home/ada/Downloads`

#### Scenario: Export directory relative
- **WHEN** `config.toml` sets `export.directory = "gpx"`
- **THEN** the command exits non-zero with a message that names `export.directory`, the config file path, and that an absolute path or one starting with `~` is expected

### Requirement: Environment overrides for credentials
The system SHALL let the environment variables `STRAVA_CLIENT_ID` and `STRAVA_CLIENT_SECRET` override the matching config file values.

#### Scenario: Environment wins
- **WHEN** `config.toml` sets `strava.client_id = "111"` and `STRAVA_CLIENT_ID=222` is set
- **THEN** the effective client ID is `222`

### Requirement: Validation errors are actionable
When the config file cannot be parsed or a value has the wrong type or an unsupported value, the system SHALL exit with a non-zero status and a message naming the file path, the offending key (or the parse error's line), and the expected value. It SHALL NOT print a stack trace.

#### Scenario: Invalid units value
- **WHEN** `config.toml` sets `units = "furlongs"`
- **THEN** the command exits non-zero with a message that names `units`, the config file path, and the allowed values `metric` and `imperial`

#### Scenario: Malformed TOML
- **WHEN** `config.toml` contains a syntax error on line 3
- **THEN** the command exits non-zero with a message that includes the file path and line 3

### Requirement: Secrets are never echoed
The system SHALL NOT print the client secret, access token or refresh token in any output, log or error message. Showing the client ID is permitted.

#### Scenario: Status output redacts secrets
- **WHEN** the user runs `strava-tui auth status`
- **THEN** the output contains no client secret or token values
