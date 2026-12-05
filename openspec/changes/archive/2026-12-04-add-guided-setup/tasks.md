## 1. Config writer

- [x] 1.1 Add `setStravaCredentials(text, clientId, secret)` (new module next to `src/config.ts`): line-level edit of the `[strava]` table (replace or insert `client_id` and `client_secret`, or append a `[strava]` table), with TOML basic-string escaping
- [x] 1.2 Verify each edit by re-parsing with the `loadConfig` logic (empty env) and comparing the client ID and secret; return `undefined` when they don't match or parsing fails
- [x] 1.3 Add `saveCredentials(file, id, secret)`: read the file (missing file means empty text), edit, atomic write through a temp file and rename, mode 0600 plus `chmod`; on an unsupported layout, return a result that carries the manual `[strava]` snippet with a secret placeholder
- [x] 1.4 Tests: new file, settings and comments kept, existing keys replaced (exactly one of each), `[strava]` table after other tables, secret containing `"` and `\`, 0644 file tightened to 0600, inline table and dotted keys rejected with the file unchanged

## 2. Auth flow changes

- [x] 2.1 Give `AuthError` a `reason` field and throw `reason: "invalid_client"` from `exchangeCode` on HTTP 400/401; update its message to suggest `strava-tui setup`
- [x] 2.2 Add an optional `credentials` option to `runAuthFlow` that overrides `requireCredentials(config)`
- [x] 2.3 Update `credentialsHelp` to lead with `strava-tui setup`, keeping the manual steps as the alternative
- [x] 2.4 Replace `/oauth/deauthorize` with `/oauth/revoke` in `constants.ts`; change `logout` to send `token=<refreshToken>` with an HTTP Basic `client_id:client_secret` header and a 5 s timeout, treat only HTTP 200 as revoked, and skip the request (reported as skipped) when no credentials are configured
- [x] 2.5 Update `cmdLogout` output for the skipped-revoke case (link to https://www.strava.com/settings/apps)
- [x] 2.6 Tests in `test/auth.test.ts`: `invalid_client` reason on 400/401, the `credentials` override wins over config and env, revoke request shape (URL, body, Basic header), 503 and network error mean not revoked but the file is deleted, no credentials means no request

## 3. Setup command

- [x] 3.1 Add a `Prompter` interface (`ask`, `askSecret`, `confirm`) and a readline-based implementation whose secret prompt mutes output while reading; Ctrl+C or a closed stdin aborts with exit code 130
- [x] 3.2 Implement `runSetup` in `src/auth/setup.ts`: warn about env overrides; confirm before replacing existing credentials (default no); print Strava's form instructions (callback domain `localhost`); wait for Enter, open https://www.strava.com/settings/api and print the URL
- [x] 3.3 Prompt for the Client ID (positive integer, trimmed, re-asked when invalid) and the Client Secret (non-empty, hidden); print the wrong-client-ID hint before waiting for the callback
- [x] 3.4 Run `runAuthFlow` with the entered credentials; on `invalid_client`, offer a retry (previous ID as the default) or exit non-zero; on other failures, print the error, ask "save anyway?" and exit non-zero
- [x] 3.5 On success, save the credentials with `saveCredentials`, save the athlete, and print the athlete's name; on an unsupported layout, print the manual snippet and exit non-zero
- [x] 3.6 Tests with a scripted `Prompter`, fake `fetch`, fake `openBrowser` and a temp config dir: happy path, already configured and declined, env warning, invalid ID re-prompt, rejection then retry success, rejection then give up (config unchanged), timeout then save anyway / don't save, secret never appears in captured output

## 4. CLI wiring

- [x] 4.1 Add a `setup` command to `resolveCommand`, `USAGE` and dispatch in `src/main.tsx`; add `stdinIsTTY` to `Io` (set in `src/cli.tsx`) and refuse `setup` with the manual instructions when stdin or stdout isn't a TTY
- [x] 4.2 In `cmdAuth`, when credentials are missing and both streams are TTYs, ask "Run setup now? [Y/n]" and run setup; otherwise keep the non-zero exit with the updated help
- [x] 4.3 Make the `Prompter` injectable through `ServiceDeps` so CLI tests can script it
- [x] 4.4 Tests in `test/cli.test.ts`: `setup` when not a TTY, `auth` with no credentials (TTY accepts / declines, non-TTY), usage text lists `setup`

## 5. Docs and checks

- [x] 5.1 Rewrite the README Setup section around `strava-tui setup` (mention that creating a Strava API app requires a Strava subscription), keep the manual `config.toml` and env var steps as an alternative, and add `setup` to the Commands table
- [x] 5.2 Run `npm run typecheck` and `npm test`, then do a manual run of `strava-tui setup` against a real Strava app
