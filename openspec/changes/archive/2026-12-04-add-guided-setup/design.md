## Context

The CLI's text commands (`auth`, `auth status`, `logout`, `sync`) print plain lines through `Io` in `src/main.tsx`. Only the bare command renders Ink. `runAuthFlow` in `src/auth/flow.ts` reads credentials from `Config` through `requireCredentials`. `Config` already has the `STRAVA_CLIENT_*` environment overrides applied, and a 400/401 from the token exchange surfaces only as a generic `AuthError` with a hint. `loadConfig` parses `config.toml` with `smol-toml`, read-only; nothing in the app writes that file today. `TokenStore` already writes atomically (temp file, then rename, mode 0600).

The proposal (Why) covers the motivation. The requirements are in `specs/credential-setup` and `specs/strava-auth`.

## Goals / Non-Goals

**Goals:**
- One linear, line-based setup flow that can be tested end to end with scripted input, a fake `fetch` and a temp config directory.
- Edits to `config.toml` that change only the credential lines and never leave a broken or half-written file.
- Reuse the existing OAuth flow without changing the plain `auth` command's behavior on the success path.

**Non-Goals:**
- Storing the secret in the OS keychain (libsecret, macOS Keychain). That would need a native dependency or shelling out per platform. Mode 0600 matches how `tokens.json` is already protected.
- A shared, project-owned Strava app or a hosted token broker (Option A in the earlier discussion).
- Editing any other settings (units, FTP and so on) from setup.
- An Ink-based setup screen.

## Decisions

### 1. Plain readline prompts, not Ink
Setup is a short linear question-and-answer flow that runs before any TUI exists, and it interleaves with `runAuthFlow`'s line output ("Opening Strava in your browser…"). `node:readline/promises` fits that naturally. An Ink screen would have to host the OAuth wait and the browser hand-off inside React state, which adds work without improving anything.

All prompting goes through a small injected `Prompter` interface (`ask(question, default?)`, `askSecret(question)`, `confirm(question, defaultYes)`). Production builds it on readline over stdin/stdout; tests pass a scripted fake. Nothing else in setup touches stdin.

**Hidden secret input:** readline is given an output stream wrapper that drops writes while a secret is being read, so typed characters, and the echo of a paste, never reach the terminal. The prompt text is written before muting starts, and a newline after the answer. Alternative: raw-mode keypress handling, which would mean re-implementing backspace and paste handling. Muting is the common, smaller approach.

### 2. Config file editing: targeted line edit, then verify by re-parsing
`smol-toml`'s `stringify` would drop the user's comments and reformat the file, which the "Existing settings kept" scenario forbids. Instead, a pure function `setStravaCredentials(text, id, secret) → string | undefined` works on lines:

- Find the `[strava]` header line, whitespace-tolerant and ignoring trailing comments. Its section runs until the next `[` table header.
- Within the section, replace any `client_id =` or `client_secret =` line in place. Insert keys that are missing directly after the header.
- If there's no `[strava]` table, append a blank line, `[strava]` and both keys at the end of the file.
- Write values as TOML basic strings, escaping backslash, double quote and control characters. The Client ID is written as a string (`"12345"`), which `loadConfig` already accepts.

Then the result is **verified**: it is parsed with the same `loadConfig` logic (with an empty environment, so env values don't mask anything), and the parsed client ID and secret must equal what was entered. If parsing fails or the values differ, the function returns `undefined` and setup prints the manual fallback. This one check covers every layout the line editor doesn't understand: inline tables, dotted keys such as `strava.client_id = …` at top level, multi-line strings, and duplicate keys. So the editor stays simple, and correctness depends on the parser, not on the editor handling every case.

The write is temp file, then rename, with mode 0600 and a `chmod` (the same pattern as `TokenStore.write`), so an existing 0644 file ends up 0600. The config directory is already created with mode 0700 by `paths`.

Alternatives considered: rewriting the whole file with `stringify` loses comments. Writing credentials to a separate `credentials.toml` would avoid editing, but it adds a second file to explain and changes the `app-config` contract.

### 3. Credentials are passed to the auth flow explicitly
`runAuthFlow` gets an optional `credentials` option. When it is given, it's used instead of `requireCredentials(config)`. Setup passes the newly typed values, so an environment override can't make setup "succeed" with different credentials than the ones it is about to save. The plain `auth` command passes nothing and behaves exactly as before.

### 4. A typed "credentials rejected" error
`exchangeCode` throws `AuthError` with `reason: "invalid_client"` when Strava returns 400 or 401, and a different reason for other failures. Setup branches on the reason: a rejection loops back to the prompts, and anything else goes to "save anyway?". The `auth` command keeps exiting non-zero, and its message now suggests `strava-tui setup`. Matching on message text was considered and rejected because it would break silently when the copy changes.

The authorization code is single-use, so each retry runs a full new `runAuthFlow`: a new `state`, a new callback server and a new browser approval. Because `approval_prompt=auto`, a user who has already approved the app usually goes straight through.

### 5. Order: sign in, then save
`runAuthFlow` stores tokens when the exchange succeeds, and setup writes `config.toml` after it returns. Saving only after Strava accepts the credentials means a typo is never saved. The rare case where tokens are stored but the config write fails is covered in Risks.

### 6. `auth` with no credentials offers setup
`cmdAuth` checks for missing credentials before starting the flow. When stdin and stdout are both TTYs, it asks "Run setup now? [Y/n]" and calls the same setup entry point. Otherwise it throws the existing `AuthError` with updated help text that names `strava-tui setup` first. `Io` gains a `stdinIsTTY` flag next to the existing `isTTY` (stdout).

### 7. Logout through `/oauth/revoke`
`logout` takes the client credentials as well. It POSTs `token=<refreshToken>` as `application/x-www-form-urlencoded` to `https://www.strava.com/oauth/revoke`, with `Authorization: Basic base64(id:secret)` and a 5 s timeout. Revoking the refresh token also revokes its access tokens, according to Strava's docs. Only HTTP 200 counts as revoked. Strava returns 200 even for unknown tokens, which is fine for a best-effort sign-out. With no credentials configured, no request is sent and the result says revocation was skipped. The local token file is always deleted first, so a failed revoke never leaves the user signed in. The `deauthorize` constant is removed.

## Risks / Trade-offs

- **The user enters a wrong Client ID.** Strava's authorize page shows a JSON error in the browser and never redirects, so the flow sits until its 5-minute timeout. → Setup checks that the ID is numeric, and the "waiting" line in setup adds: "If Strava shows an error about client_id, press Ctrl+C and run `strava-tui setup` again."
- **Tokens are stored but the config write fails** (unsupported layout or a disk error). Signing in works this time, but the next refresh can't find a secret. → Setup prints the manual `[strava]` lines (with a secret placeholder), says exactly why, and exits non-zero. The user can also use the environment variables.
- **The line editor misreads an unusual file.** → Every edit is verified by re-parsing before the atomic rename, so the worst outcome is the manual fallback, never a corrupted config.
- **Hidden input on terminals where muting doesn't take** (for example some Windows consoles). → Strava-tui only targets Unix terminals today, and muting drops output at the stream level, which doesn't depend on terminal modes.
- **Ctrl+C during prompts.** → Readline's close and SIGINT end setup with exit code 130 and nothing written. The token store and config are only written at the points described above.

## Migration Plan

No data migration. Existing `config.toml` files and environment variables keep working unchanged. Logout's endpoint switch takes effect on release, and the old endpoint keeps working until June 1, 2027, so there's no deadline pressure. Rollback is a plain revert.
