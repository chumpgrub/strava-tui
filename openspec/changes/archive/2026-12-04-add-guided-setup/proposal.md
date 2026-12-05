## Why

Strava's API only supports the OAuth authorization code flow, and both the token exchange and refresh calls require the app's `client_secret`. So every strava-tui user has to register their own Strava API application. Today that means reading the README, creating the app, hand-editing `config.toml`, running `chmod 600`, and then running `strava-tui auth`. A typo shows up only as a failed sign-in. A guided setup command can turn this into one interactive step that checks the credentials as it goes.

Separately, `strava-tui logout` calls `POST /oauth/deauthorize`, which Strava stops supporting on June 1, 2027. The recommended replacement, `POST /oauth/revoke`, has been available since June 1, 2026.

## What Changes

- New `strava-tui setup` command. It opens https://www.strava.com/settings/api and prints exactly what to fill in on Strava's form, including **Authorization Callback Domain = `localhost`**. It then asks for the Client ID and the Client Secret, with the secret hidden as it is typed.
- Setup checks the credentials straight away by running the normal OAuth sign-in. It saves them to `config.toml` only after Strava accepts them. If Strava rejects them, the user can enter them again.
- Setup writes `config.toml` itself (mode 0600, atomic write). It creates the file if it is missing, and keeps the user's other settings and comments if it exists.
- `strava-tui auth` with no credentials configured, run in an interactive terminal, offers to run setup instead of exiting with instructions. Outside a terminal it still exits non-zero, and the message now points to `strava-tui setup`.
- `strava-tui logout` revokes access through `POST /oauth/revoke`, sending the refresh token and authenticating with HTTP Basic (client ID and secret). If no credentials are configured, it still deletes the local tokens and says that remote revocation was skipped.
- README setup section rewritten around `strava-tui setup`. The manual config steps stay as an alternative.

## Capabilities

### New Capabilities
- `credential-setup`: the interactive `strava-tui setup` command. It guides the user through creating a Strava API app, collects and checks the client credentials, and saves them to the config file.

### Modified Capabilities
- `strava-auth`: the "Credentials not configured" behavior of `strava-tui auth` changes (setup is offered in a terminal, and the help points to `strava-tui setup`). Logout's remote revocation moves to `/oauth/revoke` and covers the case where credentials are missing.

## Impact

- **Code:** new `src/auth/setup.ts` (the guided flow), a new config-writing module next to `src/config.ts`, `src/auth/credentials.ts` (help text), `src/auth/flow.ts` (logout revoke, plus a typed signal that Strava rejected the credentials), `src/auth/constants.ts` (revoke endpoint), and `src/main.tsx` (`setup` command, `auth` fallback, usage text).
- **APIs:** `POST https://www.strava.com/oauth/revoke` replaces `POST /oauth/deauthorize`.
- **Dependencies:** none new. Prompts use `node:readline`, the config file is checked with the existing `smol-toml` parser, and the browser is opened with the existing `open`.
- **Docs:** README Setup and Commands sections.
- **Tests:** `test/auth.test.ts` and `test/cli.test.ts`, plus a new test file for setup and the config writer.
