import type { DatabaseSync } from "node:sqlite";
import type { Athlete, SummaryActivity } from "../api/types.js";

export const RIDE_SPORT_TYPES: ReadonlySet<string> = new Set([
  "Ride",
  "VirtualRide",
  "GravelRide",
  "MountainBikeRide",
  "EBikeRide",
  "EMountainBikeRide",
  "Velomobile",
]);

export function isRide(sportType: string): boolean {
  return RIDE_SPORT_TYPES.has(sportType);
}

export interface CachedAthlete {
  id: number;
  firstname: string;
  lastname: string;
  measurementPref: string | null;
  ftp: number | null;
  raw: Athlete;
  fetchedAt: string;
}

export interface CachedActivity {
  id: number;
  sportType: string;
  name: string;
  startDateUtc: string;
  startDateLocal: string;
  distanceM: number;
  movingTimeS: number;
  elapsedTimeS: number;
  elevationGainM: number | null;
  avgSpeedMps: number | null;
  maxSpeedMps: number | null;
  avgHr: number | null;
  maxHr: number | null;
  avgWatts: number | null;
  weightedAvgWatts: number | null;
  trainer: boolean;
  gearId: string | null;
  summaryPolyline: string | null;
  raw: SummaryActivity;
  fetchedAt: string;
}

export type SaveResult = "saved" | "skipped";

type Row = Record<string, unknown>;

const num = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v));
const str = (v: unknown): string | null => (v === null || v === undefined ? null : String(v));

export class Repo {
  constructor(
    private readonly db: DatabaseSync,
    private readonly now: () => Date = () => new Date(),
  ) {}

  private ts(): string {
    return this.now().toISOString();
  }

  saveAthlete(a: Athlete): void {
    this.db
      .prepare(
        `INSERT INTO athlete (id, firstname, lastname, measurement_pref, ftp, raw_json, fetched_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           firstname = excluded.firstname, lastname = excluded.lastname,
           measurement_pref = excluded.measurement_pref, ftp = excluded.ftp,
           raw_json = excluded.raw_json, fetched_at = excluded.fetched_at`,
      )
      .run(a.id, a.firstname, a.lastname, a.measurement_preference ?? null, a.ftp ?? null, JSON.stringify(a), this.ts());
  }

  /** The cached athlete; when an id is given, only that athlete. */
  getAthlete(id?: number): CachedAthlete | undefined {
    const row = (
      id === undefined
        ? this.db.prepare("SELECT * FROM athlete ORDER BY fetched_at DESC LIMIT 1").get()
        : this.db.prepare("SELECT * FROM athlete WHERE id = ?").get(id)
    ) as Row | undefined;
    if (!row) return undefined;
    return {
      id: Number(row.id),
      firstname: String(row.firstname),
      lastname: String(row.lastname),
      measurementPref: str(row.measurement_pref),
      ftp: num(row.ftp),
      raw: JSON.parse(String(row.raw_json)) as Athlete,
      fetchedAt: String(row.fetched_at),
    };
  }

  /** Insert or update a ride summary. Non-ride sport types are skipped. */
  upsertActivity(a: SummaryActivity): SaveResult {
    if (!isRide(a.sport_type)) return "skipped";
    this.db
      .prepare(
        `INSERT INTO activities (
           id, sport_type, name, start_date_utc, start_date_local, distance_m, moving_time_s,
           elapsed_time_s, elevation_gain_m, avg_speed_mps, max_speed_mps, avg_hr, max_hr,
           avg_watts, weighted_avg_watts, trainer, gear_id, summary_polyline, raw_json, fetched_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           sport_type = excluded.sport_type, name = excluded.name,
           start_date_utc = excluded.start_date_utc, start_date_local = excluded.start_date_local,
           distance_m = excluded.distance_m, moving_time_s = excluded.moving_time_s,
           elapsed_time_s = excluded.elapsed_time_s, elevation_gain_m = excluded.elevation_gain_m,
           avg_speed_mps = excluded.avg_speed_mps, max_speed_mps = excluded.max_speed_mps,
           avg_hr = excluded.avg_hr, max_hr = excluded.max_hr, avg_watts = excluded.avg_watts,
           weighted_avg_watts = excluded.weighted_avg_watts, trainer = excluded.trainer,
           gear_id = excluded.gear_id, summary_polyline = excluded.summary_polyline,
           raw_json = excluded.raw_json, fetched_at = excluded.fetched_at`,
      )
      .run(
        a.id,
        a.sport_type,
        a.name,
        a.start_date,
        a.start_date_local,
        a.distance,
        a.moving_time,
        a.elapsed_time,
        a.total_elevation_gain ?? null,
        a.average_speed ?? null,
        a.max_speed ?? null,
        a.average_heartrate ?? null,
        a.max_heartrate ?? null,
        a.average_watts ?? null,
        a.weighted_average_watts ?? null,
        a.trainer ? 1 : 0,
        a.gear_id ?? null,
        a.map?.summary_polyline ?? null,
        JSON.stringify(a),
        this.ts(),
      );
    return "saved";
  }

  getActivity(id: number): CachedActivity | undefined {
    const row = this.db.prepare("SELECT * FROM activities WHERE id = ?").get(id) as Row | undefined;
    if (!row) return undefined;
    return {
      id: Number(row.id),
      sportType: String(row.sport_type),
      name: String(row.name),
      startDateUtc: String(row.start_date_utc),
      startDateLocal: String(row.start_date_local),
      distanceM: Number(row.distance_m),
      movingTimeS: Number(row.moving_time_s),
      elapsedTimeS: Number(row.elapsed_time_s),
      elevationGainM: num(row.elevation_gain_m),
      avgSpeedMps: num(row.avg_speed_mps),
      maxSpeedMps: num(row.max_speed_mps),
      avgHr: num(row.avg_hr),
      maxHr: num(row.max_hr),
      avgWatts: num(row.avg_watts),
      weightedAvgWatts: num(row.weighted_avg_watts),
      trainer: Number(row.trainer) === 1,
      gearId: str(row.gear_id),
      summaryPolyline: str(row.summary_polyline),
      raw: JSON.parse(String(row.raw_json)) as SummaryActivity,
      fetchedAt: String(row.fetched_at),
    };
  }

  countActivities(): number {
    const row = this.db.prepare("SELECT COUNT(*) AS n FROM activities").get() as { n: number };
    return Number(row.n);
  }

  getSyncState(key: string): string | undefined {
    const row = this.db.prepare("SELECT value FROM sync_state WHERE key = ?").get(key) as Row | undefined;
    return row ? String(row.value) : undefined;
  }

  setSyncState(key: string, value: string): void {
    this.db
      .prepare(
        `INSERT INTO sync_state (key, value, updated_at) VALUES (?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
      )
      .run(key, value, this.ts());
  }

  saveApiUsage(snapshotJson: string): void {
    this.db
      .prepare(
        `INSERT INTO api_usage (id, snapshot_json, recorded_at) VALUES (1, ?, ?)
         ON CONFLICT(id) DO UPDATE SET snapshot_json = excluded.snapshot_json, recorded_at = excluded.recorded_at`,
      )
      .run(snapshotJson, this.ts());
  }

  loadApiUsage(): string | undefined {
    const row = this.db.prepare("SELECT snapshot_json FROM api_usage WHERE id = 1").get() as Row | undefined;
    return row ? String(row.snapshot_json) : undefined;
  }
}
