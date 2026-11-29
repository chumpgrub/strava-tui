// Minimal hand-written Strava API types: only fields we use. The full payload is
// kept as raw JSON in the local store, so later milestones can read more fields.

export interface Athlete {
  id: number;
  firstname: string;
  lastname: string;
  /** "feet" or "meters" */
  measurement_preference?: "feet" | "meters";
  ftp?: number | null;
  [key: string]: unknown;
}

export interface SummaryActivity {
  id: number;
  name: string;
  sport_type: string;
  type?: string;
  start_date: string;
  start_date_local: string;
  distance: number;
  moving_time: number;
  elapsed_time: number;
  total_elevation_gain: number;
  average_speed: number;
  max_speed: number;
  average_heartrate?: number;
  max_heartrate?: number;
  average_watts?: number;
  weighted_average_watts?: number;
  trainer: boolean;
  gear_id?: string | null;
  map?: { id?: string; summary_polyline?: string | null };
  [key: string]: unknown;
}

export interface TokenResponse {
  token_type: "Bearer";
  access_token: string;
  refresh_token: string;
  /** Unix seconds */
  expires_at: number;
  expires_in: number;
  /** Present on the authorization_code exchange, absent on refresh. */
  athlete?: Athlete;
}
