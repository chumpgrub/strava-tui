## MODIFIED Requirements

### Requirement: Sign in through a localhost OAuth callback
`strava-tui auth` SHALL start a temporary HTTP server bound only to loopback addresses (never to external interfaces) on the configured redirect port, and open the user's browser at Strava's authorization URL. The request SHALL use scopes `read,activity:read_all,profile:read_all`, a redirect URI of `http://localhost:<port>/callback`, and a random `state` value. The command SHALL also print the authorization URL, in case the browser cannot be opened. When no client ID or client secret is configured and the command runs in an interactive terminal, it SHALL offer to run `strava-tui setup`, defaulting to yes.

#### Scenario: Successful sign-in
- **WHEN** the user runs `strava-tui auth`, approves access in the browser, and Strava redirects to the callback with a valid `code` and the matching `state`
- **THEN** the system exchanges the code for tokens, stores them, shows a "signed in, you can close this tab" page in the browser, prints the athlete's name in the terminal, shuts down the server, and exits with status 0

#### Scenario: Browser cannot be opened
- **WHEN** opening the browser fails
- **THEN** the authorization URL is still printed and the command keeps waiting for the callback

#### Scenario: Credentials not configured
- **WHEN** `strava-tui auth` runs in an interactive terminal with no client ID or client secret configured
- **THEN** the command says the credentials are missing and asks whether to run setup now; accepting runs `strava-tui setup`, and declining exits non-zero with the manual instructions

#### Scenario: Credentials not configured, non-interactive
- **WHEN** `strava-tui auth` runs without an interactive terminal and with no client ID or client secret configured
- **THEN** the command exits non-zero without prompting, telling the user to run `strava-tui setup` in a terminal, or else how to create a Strava API app at https://www.strava.com/settings/api (setting the callback domain to `localhost`) and where to put the credentials

#### Scenario: Credentials rejected
- **WHEN** the token exchange fails with HTTP 400 or 401
- **THEN** the command exits non-zero with a message saying Strava rejected the client ID or secret, and suggesting `strava-tui setup` to enter them again

### Requirement: Auth status and sign-out
`strava-tui auth status` SHALL report whether the user is signed in, and if so, the athlete ID, the granted scopes and when the access token expires. `strava-tui logout` SHALL delete `tokens.json` and, as a best effort, revoke access with Strava through `POST https://www.strava.com/oauth/revoke`. The revoke request SHALL send the refresh token, authenticate with HTTP Basic using the client ID and client secret, and time out after 5 seconds. Revocation counts as confirmed only on HTTP 200. When no client credentials are configured, logout SHALL skip the remote revoke.

#### Scenario: Status when signed in
- **WHEN** the user is signed in and runs `strava-tui auth status`
- **THEN** the output shows "signed in", the athlete ID, the scopes and the token expiry, and the command exits 0

#### Scenario: Status when signed out
- **WHEN** no valid tokens exist and the user runs `strava-tui auth status`
- **THEN** the output says not signed in and the command exits with status 1

#### Scenario: Logout revokes with Strava
- **WHEN** the user is signed in with credentials configured and runs `strava-tui logout`
- **THEN** a POST to `https://www.strava.com/oauth/revoke` is sent with a form body `token=<refresh token>` and an `Authorization: Basic` header made from the client ID and secret; on HTTP 200 `tokens.json` is deleted and the output says access was revoked

#### Scenario: Logout while offline
- **WHEN** the user runs `strava-tui logout` and the revoke request fails due to a network error
- **THEN** `tokens.json` is still deleted, and the output notes the token could not be revoked remotely

#### Scenario: Logout without credentials
- **WHEN** the user is signed in but no client ID or secret is configured, and runs `strava-tui logout`
- **THEN** no revoke request is sent, `tokens.json` is deleted, and the output says access could not be revoked remotely and links to https://www.strava.com/settings/apps
