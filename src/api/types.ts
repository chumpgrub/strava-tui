// Minimal hand-written Strava API types: only fields we use. The full payload is
// kept as raw JSON in the local store, so later milestones can read more fields.

export interface Athlete {
  id: number;
  firstname: string;
  lastname: string;
  /** "feet" or "meters" */
  measurement_preference?: "feet" | "meters";
  ftp?: number | null;
  /** Present on the detailed athlete (GET /athlete with profile:read_all). */
  bikes?: SummaryGear[];
  [key: string]: unknown;
}

export interface SummaryGear {
  id: string;
  name: string;
  nickname?: string | null;
  retired?: boolean;
  primary?: boolean;
  distance?: number;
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
  pr_count?: number | null;
  /** Strava's "relative effort" */
  suffer_score?: number | null;
  /** True when power came from a power meter rather than Strava's estimate. */
  device_watts?: boolean;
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

export interface SummarySegment {
  id: number;
  name: string;
  distance?: number;
  /** Percent */
  average_grade?: number;
  [key: string]: unknown;
}

export interface DetailedSegmentEffort {
  /** A string when too large for an exact JS number. */
  id: number | string;
  name: string;
  elapsed_time: number;
  moving_time?: number;
  start_date_local?: string;
  distance?: number;
  start_index?: number;
  end_index?: number;
  average_heartrate?: number;
  average_watts?: number;
  device_watts?: boolean;
  /** 1–3 when this effort was one of the athlete's top three; null otherwise. */
  pr_rank?: number | null;
  /** 1–10 when on the KOM/QOM leaderboard top ten; null otherwise. */
  kom_rank?: number | null;
  segment: SummarySegment;
  hidden?: boolean;
  [key: string]: unknown;
}

export interface Lap {
  id?: number | string;
  /** 0- or 1-based, depending on the device. */
  lap_index: number;
  name?: string;
  distance?: number;
  elapsed_time?: number;
  moving_time?: number;
  average_speed?: number;
  max_speed?: number;
  total_elevation_gain?: number;
  average_heartrate?: number;
  average_watts?: number;
  [key: string]: unknown;
}

export interface DetailedActivity extends SummaryActivity {
  description?: string | null;
  calories?: number;
  device_name?: string | null;
  max_watts?: number;
  /** The detail's `map` adds the full-resolution `polyline`. */
  map?: { id?: string; summary_polyline?: string | null; polyline?: string | null };
  segment_efforts?: DetailedSegmentEffort[];
  laps?: Lap[];
}

export const STREAM_TYPES = [
  "time",
  "distance",
  "latlng",
  "altitude",
  "heartrate",
  "watts",
  "cadence",
  "velocity_smooth",
  "grade_smooth",
  "moving",
] as const;

export type StreamType = (typeof STREAM_TYPES)[number];

export interface StreamValues {
  time: number[];
  distance: number[];
  latlng: [number, number][];
  altitude: number[];
  heartrate: number[];
  watts: (number | null)[];
  cadence: number[];
  velocity_smooth: number[];
  grade_smooth: number[];
  /** Whether Strava considers the rider moving at each sample. */
  moving: boolean[];
}

/** Streams keyed by type; types Strava didn't return are absent. */
export type StreamSet = { [K in StreamType]?: StreamValues[K] };

/** The raw `key_by_type=true` response shape. */
export type RawStreamSet = Partial<Record<string, { data: unknown[]; [key: string]: unknown }>>;

export interface ZoneRange {
  min: number;
  /** -1 for the open-ended top zone. */
  max: number;
}

export interface AthleteZones {
  heart_rate?: { custom_zones?: boolean; zones: ZoneRange[] } | null;
  power?: { zones: ZoneRange[] } | null;
  [key: string]: unknown;
}
