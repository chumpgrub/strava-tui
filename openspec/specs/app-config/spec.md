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
The system SHALL read an optional TOML config file named `config.toml` in the config directory. It SHALL support at least these keys: `strava.client_id` (string or integer), `strava.client_secret` (string), `strava.redirect_port` (integer, default 8723) and `units` (`"metric"` or `"imperial"`, default `"metric"`). A missing config file SHALL NOT be an error; defaults apply.

#### Scenario: Config file absent
- **WHEN** no `config.toml` exists
- **THEN** the app starts with default values and reports Strava client credentials as not configured only when an operation needs them

#### Scenario: Config values applied
- **WHEN** `config.toml` sets `units = "imperial"` and `strava.redirect_port = 9000`
- **THEN** the loaded configuration has units `imperial` and redirect port 9000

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
