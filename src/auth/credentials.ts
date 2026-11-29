import type { Config } from "../config.js";
import { AuthError } from "../errors.js";

export interface ClientCredentials {
  clientId: string;
  clientSecret: string;
}

export function credentialsHelp(configPath: string): string {
  return [
    "Strava API credentials are not configured.",
    "",
    "1. Create an API application at https://www.strava.com/settings/api",
    '   and set its "Authorization Callback Domain" to: localhost',
    `2. Put its Client ID and Client Secret in ${configPath}:`,
    "",
    "     [strava]",
    '     client_id = "12345"',
    '     client_secret = "your-client-secret"',
    "",
    `   then restrict the file:  chmod 600 ${configPath}`,
    "   (or set the STRAVA_CLIENT_ID and STRAVA_CLIENT_SECRET environment variables)",
    "3. Run `strava-tui auth` again.",
  ].join("\n");
}

export function requireCredentials(config: Config): ClientCredentials {
  const { clientId, clientSecret } = config.strava;
  if (!clientId || !clientSecret) throw new AuthError(credentialsHelp(config.path));
  return { clientId, clientSecret };
}
