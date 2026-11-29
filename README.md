# strava-tui

A terminal UI for browsing your Strava rides, built with [Ink](https://github.com/vadimdemedes/ink).
See [PLAN.md](PLAN.md) for the roadmap.

## Requirements

- Node.js 22.13 or newer (uses the built-in `node:sqlite`)
- A Strava account and a personal Strava API application

## Setup

1. **Create a Strava API application** at <https://www.strava.com/settings/api>.
   Set **Authorization Callback Domain** to `localhost`.

2. **Add its credentials** to `~/.config/strava-tui/config.toml`
   (or `$XDG_CONFIG_HOME/strava-tui/config.toml`):

   ```toml
   units = "metric"          # or "imperial"

   [strava]
   client_id = "12345"
   client_secret = "your-client-secret"
   # redirect_port = 8723    # change if the port is taken
   ```

   Restrict the file: `chmod 600 ~/.config/strava-tui/config.toml`.
   Alternatively set `STRAVA_CLIENT_ID` and `STRAVA_CLIENT_SECRET`, which override the file.

3. **Install and sign in:**

   ```sh
   npm install
   npm run build
   npm link            # puts `strava-tui` on your PATH
   strava-tui auth     # opens your browser to approve access
   strava-tui          # launch the TUI
   ```

## Commands

| Command | |
|---|---|
| `strava-tui` | Launch the terminal UI |
| `strava-tui auth` | Sign in to Strava |
| `strava-tui auth status` | Show sign-in status, scopes and token expiry |
| `strava-tui logout` | Sign out and revoke access |
| `strava-tui --help` / `--version` | |

Set `STRAVA_TUI_DEBUG=1` to print stack traces on errors.

## Files

| Path | Contents |
|---|---|
| `~/.config/strava-tui/config.toml` | Your configuration |
| `~/.config/strava-tui/tokens.json` | OAuth tokens (mode 0600) |
| `~/.local/share/strava-tui/strava.db` | Local cache (SQLite) |

## Development

```sh
npm run dev -- auth status   # run from source with tsx
npm test                     # vitest
npm run typecheck
npm run build                # bundle to dist/cli.js
```
