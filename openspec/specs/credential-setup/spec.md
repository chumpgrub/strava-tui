# credential-setup Specification

## Purpose

Guides a new user through creating their own Strava API application and saving its client credentials, checking them with Strava, so they never have to edit the config file by hand.

## Requirements

### Requirement: Setup command needs an interactive terminal
`strava-tui setup` SHALL run only when stdin and stdout are both terminals. Otherwise it SHALL exit non-zero without prompting. The message SHALL explain how to configure credentials by hand in `config.toml`, or through `STRAVA_CLIENT_ID` and `STRAVA_CLIENT_SECRET`.

#### Scenario: Not a terminal
- **WHEN** `strava-tui setup` runs with stdin piped from a file
- **THEN** the command exits non-zero, prints the manual configuration instructions, and does not read stdin or write any file

### Requirement: Guide the user through creating a Strava API application
Setup SHALL print what to enter on Strava's "My API Application" form: any application name, any category, any website, and an Authorization Callback Domain of exactly `localhost`. It SHALL then wait for the user to press Enter, and open https://www.strava.com/settings/api in the browser. The URL SHALL also be printed, in case the browser cannot be opened.

#### Scenario: Instructions and browser
- **WHEN** the user runs `strava-tui setup` and presses Enter at the first prompt
- **THEN** the output names the Authorization Callback Domain value `localhost`, the browser opens at https://www.strava.com/settings/api, and the URL is printed

#### Scenario: Browser cannot be opened
- **WHEN** opening the browser fails
- **THEN** setup prints the URL, says to open it by hand, and goes on to the credential prompts

### Requirement: Collect the client credentials
Setup SHALL prompt for the Client ID and then the Client Secret. The Client ID SHALL be accepted only if it is a positive whole number, after trimming surrounding whitespace. The Client Secret SHALL be accepted only if it is non-empty after trimming. Input that does not meet these rules SHALL be asked for again, with the rule stated. The Client Secret SHALL NOT be shown on screen as it is typed.

#### Scenario: Non-numeric Client ID
- **WHEN** the user enters `abc` as the Client ID
- **THEN** setup says the Client ID is a number shown on the Strava API settings page, and asks for it again

#### Scenario: Secret is hidden
- **WHEN** the user types the Client Secret
- **THEN** none of its characters are written to the terminal

#### Scenario: Pasted values with whitespace
- **WHEN** the user pastes ` 12345 ` as the Client ID
- **THEN** it is accepted as `12345`

### Requirement: Check the credentials by signing in
After collecting the credentials, setup SHALL run the same OAuth sign-in as `strava-tui auth`, using the new credentials. If Strava rejects the credentials during the token exchange (HTTP 400 or 401), setup SHALL say so and ask for both values again (showing the previous Client ID as the default), then sign in again. The user SHALL be able to give up at that point, which exits non-zero and saves nothing.

#### Scenario: Credentials accepted
- **WHEN** the user approves access in the browser and Strava accepts the credentials
- **THEN** the credentials are saved, the tokens are stored, the athlete's name is printed, and the command exits 0

#### Scenario: Wrong secret
- **WHEN** the token exchange fails with HTTP 401
- **THEN** setup says Strava rejected the Client ID or Client Secret, offers to enter them again, and saves nothing

#### Scenario: User gives up after a rejection
- **WHEN** Strava rejects the credentials and the user declines to try again
- **THEN** the command exits non-zero and the config file is unchanged

#### Scenario: Sign-in fails for another reason
- **WHEN** sign-in fails because of a timeout, a denial in the browser, a missing scope or a busy redirect port
- **THEN** setup prints that failure's usual message, asks whether to save the credentials anyway, saves them only if the user agrees, and exits non-zero

### Requirement: Save credentials to the config file
Setup SHALL write `strava.client_id` and `strava.client_secret` to `config.toml` in the config directory. If the file does not exist, it SHALL be created with a `[strava]` table holding the two keys. If the file exists, all other keys, tables and comments SHALL be kept as they were, and existing `client_id` and `client_secret` values in the `[strava]` table SHALL be replaced. The write SHALL be atomic, and the file SHALL have mode 0600 afterwards. Setup SHALL refuse to write a file it could not read back with the same credentials, leaving the file unchanged and printing the lines to add by hand (with the secret replaced by a placeholder).

#### Scenario: No config file yet
- **WHEN** setup saves credentials and `config.toml` does not exist
- **THEN** `config.toml` is created with mode 0600 and a `[strava]` table containing the client ID and secret

#### Scenario: Existing settings kept
- **WHEN** `config.toml` contains `units = "imperial"`, a comment line, and a `[strava]` table with `redirect_port = 9000`
- **THEN** after setup the file still has `units = "imperial"`, the comment and `redirect_port = 9000`, as well as the new client ID and secret

#### Scenario: Existing credentials replaced
- **WHEN** `config.toml` already has `client_id = "111"` and a secret in `[strava]`, and the user enters client ID `222`
- **THEN** the file has exactly one `client_id`, with value `"222"`, and exactly one `client_secret`, the new one

#### Scenario: Loose permissions tightened
- **WHEN** `config.toml` exists with mode 0644 and setup saves credentials
- **THEN** the file has mode 0600 afterwards

#### Scenario: Unsupported layout
- **WHEN** `config.toml` defines the credentials in a form setup cannot edit safely, such as an inline table `strava = { client_id = "111" }`
- **THEN** the file is left unchanged, and setup prints the `[strava]` lines to add by hand, with a placeholder instead of the secret

### Requirement: Existing credentials and environment overrides
When credentials are already configured, setup SHALL show the current Client ID and ask for confirmation before replacing them, defaulting to no. When `STRAVA_CLIENT_ID` or `STRAVA_CLIENT_SECRET` is set, setup SHALL warn that the environment variable overrides the config file. Sign-in during setup SHALL use the newly entered credentials, not the environment values.

#### Scenario: Already configured
- **WHEN** `config.toml` has client ID `12345` and the user runs `strava-tui setup`
- **THEN** setup shows client ID `12345` and asks whether to replace it, and pressing Enter exits 0 with nothing changed

#### Scenario: Environment variable set
- **WHEN** `STRAVA_CLIENT_SECRET` is set and the user runs `strava-tui setup`
- **THEN** setup warns that `STRAVA_CLIENT_SECRET` overrides the config file, and goes on with setup

### Requirement: Setup never reveals the secret
Setup SHALL NOT print the Client Secret, the access token or the refresh token, including in error messages and in the manual fallback instructions.

#### Scenario: Fallback instructions
- **WHEN** setup cannot write the config file and prints manual instructions
- **THEN** the printed lines contain a placeholder in place of the secret the user entered
