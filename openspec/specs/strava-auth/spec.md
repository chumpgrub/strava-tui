# strava-auth Specification

## Purpose

Lets the user sign strava-tui into their own Strava account through OAuth, keeps the resulting tokens safe and fresh, and lets them check or end the session.

## Requirements

### Requirement: Sign in through a localhost OAuth callback
`strava-tui auth` SHALL start a temporary HTTP server bound only to loopback addresses (never to external interfaces) on the configured redirect port, and open the user's browser at Strava's authorization URL. The request SHALL use scopes `read,activity:read_all,profile:read_all`, a redirect URI of `http://localhost:<port>/callback`, and a random `state` value. The command SHALL also print the authorization URL, in case the browser cannot be opened.

#### Scenario: Successful sign-in
- **WHEN** the user runs `strava-tui auth`, approves access in the browser, and Strava redirects to the callback with a valid `code` and the matching `state`
- **THEN** the system exchanges the code for tokens, stores them, shows a "signed in, you can close this tab" page in the browser, prints the athlete's name in the terminal, shuts down the server, and exits with status 0

#### Scenario: Browser cannot be opened
- **WHEN** opening the browser fails
- **THEN** the authorization URL is still printed and the command keeps waiting for the callback

#### Scenario: Credentials not configured
- **WHEN** `strava-tui auth` runs with no client ID or client secret configured
- **THEN** the command exits non-zero, explaining how to create a Strava API app at https://www.strava.com/settings/api (setting the callback domain to `localhost`) and where to put the credentials

### Requirement: Callback validation
The callback handler SHALL reject requests whose `state` does not match. It SHALL report a Strava-side denial (`error=access_denied`), and it SHALL report a grant that is missing any required scope.

#### Scenario: State mismatch
- **WHEN** the callback receives a `state` different from the one generated
- **THEN** no token exchange happens, the browser shows an error, and the command keeps waiting

#### Scenario: User denies access
- **WHEN** Strava redirects with `error=access_denied`
- **THEN** the command exits non-zero with a message saying access was denied, and no tokens are stored

#### Scenario: Required scope not granted
- **WHEN** the user unticks "View data about your private activities", so the returned `scope` lacks `activity:read_all`
- **THEN** the command exits non-zero naming the missing scope, and no tokens are stored

### Requirement: Sign-in timeout and port conflicts
The sign-in flow SHALL give up after 5 minutes without a valid callback. If the redirect port is already in use, it SHALL fail straight away with a message naming the port and the `strava.redirect_port` setting.

#### Scenario: Timeout
- **WHEN** no valid callback arrives within 5 minutes
- **THEN** the server stops and the command exits non-zero with a timeout message

#### Scenario: Port in use
- **WHEN** another process is listening on the redirect port
- **THEN** the command exits non-zero with a message naming the port and how to change it

### Requirement: Secure token storage
The system SHALL store the access token, refresh token, expiry time, granted scopes and athlete ID in `tokens.json` in the config directory, with file mode 0600. Writes SHALL be atomic, so a crash cannot leave a half-written file.

#### Scenario: Token file permissions
- **WHEN** sign-in succeeds
- **THEN** `tokens.json` exists with mode 0600 and contains the expiry, scopes and athlete ID

#### Scenario: Corrupt token file
- **WHEN** `tokens.json` exists but is not valid JSON
- **THEN** the system treats the user as signed out and tells them to run `strava-tui auth`

### Requirement: Automatic token refresh
Before any API request, the system SHALL refresh the access token if it expires within 5 minutes, and SHALL persist the new tokens (Strava may rotate the refresh token). Concurrent requests SHALL share a single refresh. If Strava rejects the refresh token, the system SHALL treat the user as signed out.

#### Scenario: Near-expiry refresh
- **WHEN** an API request is made and the access token expires in 2 minutes
- **THEN** the token is refreshed first, the new tokens are saved, and the request uses the new access token

#### Scenario: Concurrent refresh
- **WHEN** three requests start at once with an expired token
- **THEN** exactly one refresh request is sent to Strava

#### Scenario: Revoked refresh token
- **WHEN** the refresh request fails with HTTP 400 or 401
- **THEN** the request fails with a "not signed in" error that tells the user to run `strava-tui auth`

### Requirement: Auth status and sign-out
`strava-tui auth status` SHALL report whether the user is signed in, and if so, the athlete ID, the granted scopes and when the access token expires. `strava-tui logout` SHALL revoke the token with Strava (best effort) and delete `tokens.json`.

#### Scenario: Status when signed in
- **WHEN** the user is signed in and runs `strava-tui auth status`
- **THEN** the output shows "signed in", the athlete ID, the scopes and the token expiry, and the command exits 0

#### Scenario: Status when signed out
- **WHEN** no valid tokens exist and the user runs `strava-tui auth status`
- **THEN** the output says not signed in and the command exits with status 1

#### Scenario: Logout while offline
- **WHEN** the user runs `strava-tui logout` and the revoke request fails due to a network error
- **THEN** `tokens.json` is still deleted, and the output notes the token could not be revoked remotely
