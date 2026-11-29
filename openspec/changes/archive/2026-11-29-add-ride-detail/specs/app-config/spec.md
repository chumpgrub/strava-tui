## MODIFIED Requirements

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

A `sync.interval_minutes` of `0` SHALL turn off interval syncing in the TUI. When `ftp` is set, it SHALL override the athlete's FTP from Strava, as described in `ride-metrics`. A missing config file SHALL NOT be an error; defaults apply.

#### Scenario: Config file absent
- **WHEN** no `config.toml` exists
- **THEN** the app starts with default values, including a 15-minute sync interval and no FTP override, and reports Strava client credentials as not configured only when an operation needs them

#### Scenario: Config values applied
- **WHEN** `config.toml` sets `units = "imperial"`, `strava.redirect_port = 9000`, `sync.interval_minutes = 30` and `ftp = 255`
- **THEN** the loaded configuration has units `imperial`, redirect port 9000, a 30-minute sync interval and an FTP override of 255 W

#### Scenario: Interval disabled
- **WHEN** `config.toml` sets `sync.interval_minutes = 0`
- **THEN** the TUI syncs on launch and on `r`, but never on a timer

#### Scenario: Interval out of range
- **WHEN** `config.toml` sets `sync.interval_minutes = 2`
- **THEN** the command exits non-zero with a message that names `sync.interval_minutes`, the config file path, and the allowed values (0, or 5 to 1440)

#### Scenario: FTP out of range
- **WHEN** `config.toml` sets `ftp = 20`
- **THEN** the command exits non-zero with a message that names `ftp`, the config file path, and the allowed range (50 to 1000)
