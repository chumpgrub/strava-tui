# strava-tui

A terminal UI for browsing your Strava rides, built with [Ink](https://github.com/vadimdemedes/ink).
See [PLAN.md](PLAN.md) for the roadmap.

## Requirements

- Node.js 22.13 or newer (uses the built-in `node:sqlite`)
- A Strava account and a personal Strava API application
- A terminal font with braille glyphs (U+2800–U+28FF) for charts; most monospace fonts have them

## Setup

strava-tui signs in to Strava through your own Strava API application, so each
user creates one. Creating a Strava API application requires a Strava subscription.

1. **Install:**

   ```sh
   npm install
   npm run build
   npm link            # puts `strava-tui` on your PATH
   ```

2. **Run the guided setup:**

   ```sh
   strava-tui setup
   ```

   It opens <https://www.strava.com/settings/api> and tells you what to fill in on
   Strava's form (the **Authorization Callback Domain** must be `localhost`). Then
   it asks for the app's Client ID and Client Secret (the secret is hidden as you
   type), checks them by signing you in, and saves them to
   `~/.config/strava-tui/config.toml` (mode 0600), keeping any other settings there.

3. **Launch the TUI:** `strava-tui`

### Setting up the credentials by hand

Instead of `strava-tui setup`, you can create the app at
<https://www.strava.com/settings/api> yourself (Authorization Callback Domain
`localhost`) and add its credentials to `~/.config/strava-tui/config.toml`
(or `$XDG_CONFIG_HOME/strava-tui/config.toml`):

```toml
units = "metric"          # or "imperial"

[sync]
interval_minutes = 15     # background sync while the TUI is open; 0 = off, else 5–1440

[strava]
client_id = "12345"
client_secret = "your-client-secret"
# redirect_port = 8723    # change if the port is taken
```

Restrict the file with `chmod 600 ~/.config/strava-tui/config.toml`, then run
`strava-tui auth` to sign in. Alternatively set `STRAVA_CLIENT_ID` and
`STRAVA_CLIENT_SECRET`, which override the file.

## Commands

| Command | |
|---|---|
| `strava-tui` | Launch the terminal UI |
| `strava-tui setup` | Create your Strava API app and save its credentials (guided) |
| `strava-tui auth` | Sign in to Strava |
| `strava-tui auth status` | Show sign-in status, scopes and token expiry |
| `strava-tui logout` | Sign out and revoke access |
| `strava-tui sync` | Fetch new and changed rides, then exit (good for cron) |
| `strava-tui sync --full` | Re-fetch all history and remove rides deleted on Strava |
| `strava-tui --help` / `--version` | |

Set `STRAVA_TUI_DEBUG=1` to print stack traces on errors.

## Syncing

The first sync pages through your whole Strava history (summaries only, about one API request per 200
activities) and resumes where it left off if interrupted. After that, each sync re-checks the last 7 days,
which picks up new rides, late uploads, renames and deletions in that window. Older edits or deletions need
`strava-tui sync --full`. Inside the TUI, syncs run on launch, every `sync.interval_minutes`, and on `r`.
Background syncing pauses at 80% of Strava's rate limit and resumes when the window resets.

## Keys

| Key | Feed | Ride view |
|---|---|---|
| `j` / `k`, `↓` / `↑` | Next / previous ride | |
| `g` / `G` | First / last ride | |
| `PgDn` / `PgUp` | One screen down / up | |
| `Enter` | Open the selected ride | |
| `/` | Search ride names (fuzzy); `Enter` keeps it, `Esc` clears it | |
| `f` | Filters: date range, outdoor/indoor, bike, minimum distance | |
| `Esc` | Clear the search | Back to the feed |
| `h` / `l`, `←` / `→` | | Charts tab: move the cursor (`H` / `L`: 10 columns; `g` / `G`: start / end) |
| `x` | | Charts tab: charts against distance / time |
| `o` | | Open the ride on strava.com |
| `r` | Sync now | Sync now |
| `?` | Help | Help |
| `q` / `Ctrl+C` | Quit | Quit |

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
