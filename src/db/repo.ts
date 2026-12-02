import type { DatabaseSync, StatementSync } from "node:sqlite";
import { gunzipSync, gzipSync } from "node:zlib";
import type {
  Athlete,
  AthleteZones,
  DetailedActivity,
  StreamSet,
  StreamType,
  StreamValues,
  SummaryActivity,
  SummaryGear,
} from "../api/types.js";
import type { LoadMethod } from "../analysis/load.js";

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
  prCount: number | null;
  sufferScore: number | null;
  raw: SummaryActivity;
  fetchedAt: string;
}

/** The lightweight per-ride fields the feed needs (no raw JSON). */
export interface FeedRide {
  id: number;
  sportType: string;
  name: string;
  startDateUtc: string;
  startDateLocal: string;
  distanceM: number;
  movingTimeS: number;
  elevationGainM: number | null;
  avgSpeedMps: number | null;
  avgHr: number | null;
  avgWatts: number | null;
  trainer: boolean;
  gearId: string | null;
  prCount: number | null;
  sufferScore: number | null;
  /** Strava's energy figure from the cached summary (indoor rides have it). */
  kilojoules: number | null;
}

export interface CachedGear {
  id: string;
  name: string;
  retired: boolean;
}

export type SaveResult = "new" | "updated" | "skipped";

export interface CachedEffort {
  /** Strava's effort ID, as a decimal string (it can exceed 2^53). */
  id: string;
  segmentId: number;
  name: string;
  effortIndex: number;
  startIndex: number | null;
  endIndex: number | null;
  distanceM: number | null;
  /** Segment average grade, percent. */
  avgGrade: number | null;
  elapsedTimeS: number | null;
  movingTimeS: number | null;
  avgHr: number | null;
  avgWatts: number | null;
  prRank: number | null;
  komRank: number | null;
  startDateLocal: string | null;
}

/** A cached effort on a segment, with the ride it belongs to. */
export interface SegmentEffortRow extends CachedEffort {
  activityId: number;
  rideName: string;
  sportType: string;
  trainer: boolean;
}

export interface CachedLap {
  lapIndex: number;
  distanceM: number | null;
  elapsedTimeS: number | null;
  movingTimeS: number | null;
  avgSpeedMps: number | null;
  elevationGainM: number | null;
  avgHr: number | null;
  avgWatts: number | null;
}

/** Everything cached about one ride beyond its summary. */
export interface CachedRideDetail {
  ride: CachedActivity;
  detail: DetailedActivity | null;
  detailFetchedAt: string | null;
  /** Set once streams were fetched, even when Strava had none. */
  streamsFetchedAt: string | null;
  efforts: CachedEffort[];
  laps: CachedLap[];
  /** Stream types cached for the ride (values are read lazily with `readStream`). */
  streamTypes: StreamType[];
}

export interface CachedZones {
  zones: AthleteZones;
  fetchedAt: string;
}

export interface SaveCounts {
  added: number;
  updated: number;
  skipped: number;
}

/** A ride's cached training load and the inputs it was computed from. */
export interface CachedLoad {
  load: number | null;
  method: LoadMethod;
  lowConfidence: boolean;
  ftp: number | null;
  lthr: number | null;
  streamsFetchedAt: string | null;
}

/** What the fitness trend needs per ride: summary fields, when streams were fetched, and any cached load. */
export interface RideLoadRow {
  id: number;
  name: string;
  sportType: string;
  trainer: boolean;
  startDateLocal: string;
  distanceM: number;
  movingTimeS: number;
  elevationGainM: number | null;
  avgHr: number | null;
  streamsFetchedAt: string | null;
  cached: CachedLoad | null;
}

export interface SaveLoad extends CachedLoad {
  activityId: number;
}

type Row = Record<string, unknown>;

/** One feed-query row, in column order, as node:sqlite returns it with `setReturnArrays`. */
type FeedTuple = [
  id: number,
  sportType: string,
  name: string,
  startDateUtc: string,
  startDateLocal: string,
  distanceM: number,
  movingTimeS: number,
  elevationGainM: number | null,
  avgSpeedMps: number | null,
  avgHr: number | null,
  avgWatts: number | null,
  trainer: number,
  gearId: string | null,
  prCount: number | null,
  sufferScore: number | null,
  kilojoules: number | null,
];

const num = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v));
const str = (v: unknown): string | null => (v === null || v === undefined ? null : String(v));

function effortFromRow(r: Row): CachedEffort {
  return {
    id: String(r.id),
    segmentId: Number(r.segment_id),
    name: String(r.name),
    effortIndex: Number(r.effort_index),
    startIndex: num(r.start_index),
    endIndex: num(r.end_index),
    distanceM: num(r.distance_m),
    avgGrade: num(r.avg_grade),
    elapsedTimeS: num(r.elapsed_time_s),
    movingTimeS: num(r.moving_time_s),
    avgHr: num(r.avg_hr),
    avgWatts: num(r.avg_watts),
    prRank: num(r.pr_rank),
    komRank: num(r.kom_rank),
    startDateLocal: str(r.start_date_local),
  };
}

export class Repo {
  constructor(
    private readonly db: DatabaseSync,
    private readonly now: () => Date = () => new Date(),
  ) {}

  private ts(): string {
    return this.now().toISOString();
  }

  /** Run `fn` atomically. Nested calls join the outer transaction. */
  transaction<T>(fn: () => T): T {
    if (this.db.isTransaction) return fn();
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const result = fn();
      this.db.exec("COMMIT");
      return result;
    } catch (err) {
      if (this.db.isTransaction) this.db.exec("ROLLBACK");
      throw err;
    }
  }

  /** Save the athlete and, when the payload lists bikes, replace the cached bikes. */
  saveAthlete(a: Athlete): void {
    this.transaction(() => {
      this.writeAthlete(a);
      if (Array.isArray(a.bikes)) this.replaceGear(a.bikes);
    });
  }

  private writeAthlete(a: Athlete): void {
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

  private replaceGear(bikes: SummaryGear[]): void {
    const ts = this.ts();
    const upsert = this.db.prepare(
      `INSERT INTO gear (id, name, retired, fetched_at) VALUES (?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET name = excluded.name, retired = excluded.retired, fetched_at = excluded.fetched_at`,
    );
    for (const b of bikes) {
      const name = (b.nickname || b.name || b.id).trim();
      upsert.run(b.id, name, b.retired ? 1 : 0, ts);
    }
    this.db
      .prepare("DELETE FROM gear WHERE id NOT IN (SELECT value FROM json_each(?))")
      .run(JSON.stringify(bikes.map((b) => b.id)));
  }

  listGear(): CachedGear[] {
    const rows = this.db.prepare("SELECT id, name, retired FROM gear ORDER BY retired, name").all() as Row[];
    return rows.map((r) => ({ id: String(r.id), name: String(r.name), retired: Number(r.retired) === 1 }));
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
    const exists = this.db.prepare("SELECT 1 FROM activities WHERE id = ?").get(a.id) !== undefined;
    this.db
      .prepare(
        `INSERT INTO activities (
           id, sport_type, name, start_date_utc, start_date_local, distance_m, moving_time_s,
           elapsed_time_s, elevation_gain_m, avg_speed_mps, max_speed_mps, avg_hr, max_hr,
           avg_watts, weighted_avg_watts, trainer, gear_id, summary_polyline, pr_count, suffer_score,
           raw_json, fetched_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           sport_type = excluded.sport_type, name = excluded.name,
           start_date_utc = excluded.start_date_utc, start_date_local = excluded.start_date_local,
           distance_m = excluded.distance_m, moving_time_s = excluded.moving_time_s,
           elapsed_time_s = excluded.elapsed_time_s, elevation_gain_m = excluded.elevation_gain_m,
           avg_speed_mps = excluded.avg_speed_mps, max_speed_mps = excluded.max_speed_mps,
           avg_hr = excluded.avg_hr, max_hr = excluded.max_hr, avg_watts = excluded.avg_watts,
           weighted_avg_watts = excluded.weighted_avg_watts, trainer = excluded.trainer,
           gear_id = excluded.gear_id, summary_polyline = excluded.summary_polyline,
           pr_count = excluded.pr_count, suffer_score = excluded.suffer_score,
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
        a.pr_count ?? null,
        a.suffer_score ?? null,
        JSON.stringify(a),
        this.ts(),
      );
    return exists ? "updated" : "new";
  }

  /** Upsert a page of activities in one transaction. */
  upsertActivities(list: readonly SummaryActivity[]): SaveCounts {
    return this.transaction(() => {
      const counts: SaveCounts = { added: 0, updated: 0, skipped: 0 };
      for (const a of list) {
        const r = this.upsertActivity(a);
        if (r === "new") counts.added++;
        else if (r === "updated") counts.updated++;
        else counts.skipped++;
      }
      return counts;
    });
  }

  private feedStatement?: StatementSync;

  /**
   * All cached rides, newest first, with only the fields the feed shows. This is
   * a hot path (the feed re-reads every ride after each sync page), so it reuses
   * one statement and reads rows as arrays rather than keyed objects.
   */
  listFeedRides(): FeedRide[] {
    if (!this.feedStatement) {
      this.feedStatement = this.db.prepare(
        `SELECT id, sport_type, name, start_date_utc, start_date_local, distance_m, moving_time_s,
                elevation_gain_m, avg_speed_mps, avg_hr, avg_watts, trainer, gear_id, pr_count, suffer_score,
                json_extract(raw_json, '$.kilojoules')
         FROM activities ORDER BY start_date_utc DESC, id DESC`,
      );
      this.feedStatement.setReturnArrays(true);
    }
    const rows = this.feedStatement.all() as unknown as FeedTuple[];
    return rows.map((t) => ({
      id: t[0],
      sportType: t[1],
      name: t[2],
      startDateUtc: t[3],
      startDateLocal: t[4],
      distanceM: t[5],
      movingTimeS: t[6],
      elevationGainM: t[7],
      avgSpeedMps: t[8],
      avgHr: t[9],
      avgWatts: t[10],
      trainer: t[11] === 1,
      gearId: t[12],
      prCount: t[13],
      sufferScore: t[14],
      kilojoules: t[15],
    }));
  }

  /** Start time (UTC ISO) of the most recent cached ride. */
  latestStartUtc(): string | undefined {
    const row = this.db.prepare("SELECT start_date_utc FROM activities ORDER BY start_date_utc DESC LIMIT 1").get() as
      | Row
      | undefined;
    return row ? String(row.start_date_utc) : undefined;
  }

  deleteRide(id: number): boolean {
    return Number(this.db.prepare("DELETE FROM activities WHERE id = ?").run(id).changes) > 0;
  }

  /**
   * Remove every ride that started after `fromUtc` (or any time, when null) and
   * whose id is not in `keepIds`. Returns how many were removed.
   */
  deleteRidesInWindow(fromUtc: string | null, keepIds: Iterable<number>): number {
    const keep = JSON.stringify([...keepIds]);
    const res = this.db
      .prepare(
        `DELETE FROM activities
         WHERE (?1 IS NULL OR julianday(start_date_utc) > julianday(?1))
           AND id NOT IN (SELECT value FROM json_each(?2))`,
      )
      .run(fromUtc, keep);
    return Number(res.changes);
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
      prCount: num(row.pr_count),
      sufferScore: num(row.suffer_score),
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

  /**
   * Save a ride's detail and replace its segment efforts and laps, atomically.
   * Returns false (and writes nothing) when the ride isn't cached.
   */
  saveActivityDetail(id: number, d: DetailedActivity): boolean {
    return this.transaction(() => {
      const res = this.db
        .prepare("UPDATE activities SET detail_json = ?, detail_fetched_at = ? WHERE id = ?")
        .run(JSON.stringify(d), this.ts(), id);
      if (Number(res.changes) === 0) return false;
      this.db.prepare("DELETE FROM segment_efforts WHERE activity_id = ?").run(id);
      this.db.prepare("DELETE FROM laps WHERE activity_id = ?").run(id);
      const effort = this.db.prepare(
        `INSERT INTO segment_efforts (
           id, activity_id, segment_id, name, effort_index, start_index, end_index, distance_m, avg_grade,
           elapsed_time_s, moving_time_s, avg_hr, avg_watts, pr_rank, kom_rank, start_date_local, raw_json)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      );
      (d.segment_efforts ?? []).forEach((e, i) => {
        effort.run(
          String(e.id),
          id,
          e.segment?.id ?? 0,
          e.name ?? e.segment?.name ?? "",
          i,
          e.start_index ?? null,
          e.end_index ?? null,
          e.distance ?? e.segment?.distance ?? null,
          e.segment?.average_grade ?? null,
          e.elapsed_time ?? null,
          e.moving_time ?? null,
          e.average_heartrate ?? null,
          e.average_watts ?? null,
          e.pr_rank ?? null,
          e.kom_rank ?? null,
          e.start_date_local ?? null,
          JSON.stringify(e),
        );
      });
      const lap = this.db.prepare(
        `INSERT OR REPLACE INTO laps (
           activity_id, lap_index, distance_m, elapsed_time_s, moving_time_s, avg_speed_mps,
           elevation_gain_m, avg_hr, avg_watts, raw_json)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      );
      (d.laps ?? []).forEach((l, i) => {
        lap.run(
          id,
          l.lap_index ?? i + 1,
          l.distance ?? null,
          l.elapsed_time ?? null,
          l.moving_time ?? null,
          l.average_speed ?? null,
          l.total_elevation_gain ?? null,
          l.average_heartrate ?? null,
          l.average_watts ?? null,
          JSON.stringify(l),
        );
      });
      return true;
    });
  }

  /**
   * Replace a ride's cached streams (each type gzipped JSON) and record that
   * they were fetched, even when the set is empty. False when the ride isn't cached.
   */
  saveStreams(id: number, streams: StreamSet): boolean {
    return this.transaction(() => {
      const res = this.db.prepare("UPDATE activities SET streams_fetched_at = ? WHERE id = ?").run(this.ts(), id);
      if (Number(res.changes) === 0) return false;
      this.db.prepare("DELETE FROM streams WHERE activity_id = ?").run(id);
      const ins = this.db.prepare("INSERT INTO streams (activity_id, type, data) VALUES (?, ?, ?)");
      for (const [type, values] of Object.entries(streams)) {
        if (values) ins.run(id, type, gzipSync(JSON.stringify(values)));
      }
      return true;
    });
  }

  /** One cached stream's values, or undefined when not cached. */
  readStream<K extends StreamType>(id: number, type: K): StreamValues[K] | undefined {
    const row = this.db.prepare("SELECT data FROM streams WHERE activity_id = ? AND type = ?").get(id, type) as
      | { data: Uint8Array }
      | undefined;
    if (!row) return undefined;
    return JSON.parse(gunzipSync(row.data).toString("utf8")) as StreamValues[K];
  }

  getActivityDetail(id: number): CachedRideDetail | undefined {
    const ride = this.getActivity(id);
    if (!ride) return undefined;
    const meta = this.db
      .prepare("SELECT detail_json, detail_fetched_at, streams_fetched_at FROM activities WHERE id = ?")
      .get(id) as Row;
    const efforts = (
      this.db.prepare("SELECT * FROM segment_efforts WHERE activity_id = ? ORDER BY effort_index").all(id) as Row[]
    ).map(effortFromRow);
    const laps = (this.db.prepare("SELECT * FROM laps WHERE activity_id = ? ORDER BY lap_index").all(id) as Row[]).map(
      (r): CachedLap => ({
        lapIndex: Number(r.lap_index),
        distanceM: num(r.distance_m),
        elapsedTimeS: num(r.elapsed_time_s),
        movingTimeS: num(r.moving_time_s),
        avgSpeedMps: num(r.avg_speed_mps),
        elevationGainM: num(r.elevation_gain_m),
        avgHr: num(r.avg_hr),
        avgWatts: num(r.avg_watts),
      }),
    );
    const streamTypes = (
      this.db.prepare("SELECT type FROM streams WHERE activity_id = ? ORDER BY type").all(id) as Row[]
    ).map((r) => String(r.type) as StreamType);
    return {
      ride,
      detail: meta.detail_json == null ? null : (JSON.parse(String(meta.detail_json)) as DetailedActivity),
      detailFetchedAt: str(meta.detail_fetched_at),
      streamsFetchedAt: str(meta.streams_fetched_at),
      efforts,
      laps,
      streamTypes,
    };
  }

  /** Ids, newest first, of rides among the `n` most recent that lack detail or streams. */
  recentRidesLackingDetail(n: number): number[] {
    const rows = this.db
      .prepare(
        `SELECT id FROM (
           SELECT id, start_date_utc, detail_fetched_at, streams_fetched_at FROM activities
           ORDER BY start_date_utc DESC, id DESC LIMIT ?)
         WHERE detail_fetched_at IS NULL OR streams_fetched_at IS NULL
         ORDER BY start_date_utc DESC, id DESC`,
      )
      .all(n) as Row[];
    return rows.map((r) => Number(r.id));
  }

  /** Ids, newest first, of up to `n` rides whose streams have never been fetched (empty sets count as fetched). */
  ridesLackingStreams(n: number): number[] {
    const rows = this.db
      .prepare("SELECT id FROM activities WHERE streams_fetched_at IS NULL ORDER BY start_date_utc DESC, id DESC LIMIT ?")
      .all(n) as Row[];
    return rows.map((r) => Number(r.id));
  }

  /** How many cached rides have had their streams fetched, of how many. */
  streamsProgress(): { fetched: number; total: number } {
    const row = this.db
      .prepare("SELECT COUNT(*) AS total, COUNT(streams_fetched_at) AS fetched FROM activities")
      .get() as Row;
    return { fetched: Number(row.fetched), total: Number(row.total) };
  }

  /**
   * Every cached effort on a segment, across rides, newest first by the
   * effort's local start, then by ride and position in the ride, with each
   * effort's ride name, sport type and trainer flag.
   */
  segmentEfforts(segmentId: number): SegmentEffortRow[] {
    const rows = this.db
      .prepare(
        `SELECT e.id, e.segment_id, e.name, e.effort_index, e.start_index, e.end_index, e.distance_m, e.avg_grade,
                e.elapsed_time_s, e.moving_time_s, e.avg_hr, e.avg_watts, e.pr_rank, e.kom_rank, e.start_date_local,
                e.activity_id, a.name AS ride_name, a.sport_type, a.trainer
         FROM segment_efforts e JOIN activities a ON a.id = e.activity_id
         WHERE e.segment_id = ?
         ORDER BY e.start_date_local DESC, e.activity_id DESC, e.effort_index DESC`,
      )
      .all(segmentId) as Row[];
    return rows.map((r) => ({
      ...effortFromRow(r),
      activityId: Number(r.activity_id),
      rideName: String(r.ride_name),
      sportType: String(r.sport_type),
      trainer: Number(r.trainer) === 1,
    }));
  }

  /** Ids, newest first, of up to `n` rides whose detail has never been fetched. */
  ridesLackingDetail(n: number): number[] {
    const rows = this.db
      .prepare("SELECT id FROM activities WHERE detail_fetched_at IS NULL ORDER BY start_date_utc DESC, id DESC LIMIT ?")
      .all(n) as Row[];
    return rows.map((r) => Number(r.id));
  }

  /** How many cached rides have their detail cached, of how many. */
  detailProgress(): { fetched: number; total: number } {
    const row = this.db
      .prepare("SELECT COUNT(*) AS total, COUNT(detail_fetched_at) AS fetched FROM activities")
      .get() as Row;
    return { fetched: Number(row.fetched), total: Number(row.total) };
  }

  /** Every cached ride, oldest first, with the fields the fitness trend needs and its cached load, if any. */
  listRideLoads(): RideLoadRow[] {
    const rows = this.db
      .prepare(
        `SELECT a.id, a.name, a.sport_type, a.trainer, a.start_date_local, a.distance_m, a.moving_time_s,
                a.elevation_gain_m, a.avg_hr, a.streams_fetched_at,
                l.activity_id AS l_id, l.load, l.method, l.low_confidence, l.ftp, l.lthr,
                l.streams_fetched_at AS l_streams
         FROM activities a LEFT JOIN ride_loads l ON l.activity_id = a.id
         ORDER BY a.start_date_local, a.id`,
      )
      .all() as Row[];
    return rows.map((r) => ({
      id: Number(r.id),
      name: String(r.name),
      sportType: String(r.sport_type),
      trainer: Number(r.trainer) === 1,
      startDateLocal: String(r.start_date_local),
      distanceM: Number(r.distance_m),
      movingTimeS: Number(r.moving_time_s),
      elevationGainM: num(r.elevation_gain_m),
      avgHr: num(r.avg_hr),
      streamsFetchedAt: str(r.streams_fetched_at),
      cached:
        r.l_id == null
          ? null
          : {
              load: num(r.load),
              method: String(r.method) as LoadMethod,
              lowConfidence: Number(r.low_confidence) === 1,
              ftp: num(r.ftp),
              lthr: num(r.lthr),
              streamsFetchedAt: str(r.l_streams),
            },
    }));
  }

  /** Upsert computed loads in one transaction. Rides no longer cached are skipped. */
  saveRideLoads(rows: readonly SaveLoad[]): void {
    if (rows.length === 0) return;
    this.transaction(() => {
      const ts = this.ts();
      const upsert = this.db.prepare(
        `INSERT INTO ride_loads (activity_id, load, method, low_confidence, ftp, lthr, streams_fetched_at, computed_at)
         SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8 WHERE EXISTS (SELECT 1 FROM activities WHERE id = ?1)
         ON CONFLICT(activity_id) DO UPDATE SET
           load = excluded.load, method = excluded.method, low_confidence = excluded.low_confidence,
           ftp = excluded.ftp, lthr = excluded.lthr, streams_fetched_at = excluded.streams_fetched_at,
           computed_at = excluded.computed_at`,
      );
      for (const r of rows) {
        upsert.run(r.activityId, r.load, r.method, r.lowConfidence ? 1 : 0, r.ftp, r.lthr, r.streamsFetchedAt, ts);
      }
    });
  }

  saveZones(zones: AthleteZones): void {
    this.db
      .prepare(
        `INSERT INTO athlete_zones (id, zones_json, fetched_at) VALUES (1, ?, ?)
         ON CONFLICT(id) DO UPDATE SET zones_json = excluded.zones_json, fetched_at = excluded.fetched_at`,
      )
      .run(JSON.stringify(zones), this.ts());
  }

  getZones(): CachedZones | undefined {
    const row = this.db.prepare("SELECT zones_json, fetched_at FROM athlete_zones WHERE id = 1").get() as Row | undefined;
    return row ? { zones: JSON.parse(String(row.zones_json)) as AthleteZones, fetchedAt: String(row.fetched_at) } : undefined;
  }
}
