import type { FtpSource, LthrSource } from "../analysis/ftp.js";
import { type LoadMethod, rideLoad } from "../analysis/load.js";
import type { StreamType, StreamValues } from "../api/types.js";
import type { Repo, RideLoadRow, SaveLoad } from "../db/repo.js";
import { isIndoor } from "../ride.js";

/** Rides recomputed per tick, so a big recompute doesn't stall rendering. */
export const CHUNK = 50;

export interface Thresholds {
  ftp: { watts: number; source: FtpSource } | null;
  lthr: { bpm: number; source: LthrSource } | null;
}

/** A ride as the fitness trend sees it: summary fields plus its current load. */
export interface LoadedRide {
  id: number;
  name: string;
  startDateLocal: string;
  distanceM: number;
  movingTimeS: number;
  elevationGainM: number | null;
  streamsCached: boolean;
  load: number | null;
  method: LoadMethod;
  lowConfidence: boolean;
}

export interface LoadSnapshot {
  /** Oldest first. */
  rides: LoadedRide[];
  thresholds: Thresholds;
  /** Rides whose load is still being recomputed. */
  pending: number;
  version: number;
}

/** Whether a ride's cached load was computed from the inputs it would use now. */
export function isFresh(row: RideLoadRow, t: Thresholds): boolean {
  const c = row.cached;
  if (!c) return false;
  if (c.streamsFetchedAt !== row.streamsFetchedAt) return false;
  // FTP only matters indoors (power is never used outdoors); LTHR for anything not by power.
  if (isIndoor(row) && c.ftp !== (t.ftp?.watts ?? null)) return false;
  if (c.method !== "power" && c.lthr !== (t.lthr?.bpm ?? null)) return false;
  return true;
}

const toRide = (row: RideLoadRow, l: { load: number | null; method: LoadMethod; lowConfidence: boolean } | null): LoadedRide => ({
  id: row.id,
  name: row.name,
  startDateLocal: row.startDateLocal,
  distanceM: row.distanceM,
  movingTimeS: row.movingTimeS,
  elevationGainM: row.elevationGainM,
  streamsCached: row.streamsFetchedAt !== null,
  load: l?.load ?? null,
  method: l?.method ?? "none",
  lowConfidence: l?.lowConfidence ?? false,
});

/**
 * Keeps every ride's training load current: cached loads are reused while
 * their inputs (FTP, LTHR, when streams were fetched) are unchanged, and
 * stale ones are recomputed in chunks, newest first, saving each chunk and
 * notifying listeners as it lands.
 */
export class LoadService {
  private readonly listeners = new Set<() => void>();
  private snapshot: LoadSnapshot = { rides: [], thresholds: { ftp: null, lthr: null }, pending: 0, version: 0 };
  private running: Promise<void> | null = null;
  private again = false;
  private stopped = false;

  constructor(
    private readonly deps: {
      repo: Repo;
      thresholds: () => Thresholds;
      /** Runs `fn` on a later tick (tests may pass their own). */
      defer?: (fn: () => void) => void;
    },
  ) {}

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getSnapshot = (): LoadSnapshot => this.snapshot;

  /** Resolves once no recompute is running. */
  async idle(): Promise<void> {
    while (this.running) await this.running;
  }

  stop(): void {
    this.stopped = true;
  }

  /**
   * Re-read the rides and recompute stale loads. Called on open and whenever
   * rides, streams or thresholds may have changed; a call during a run
   * restarts it once that run's current chunk lands.
   */
  refresh(): Promise<void> {
    if (this.running) {
      this.again = true;
      return this.running;
    }
    this.running = (async () => {
      do {
        this.again = false;
        await this.run();
      } while (this.again && !this.stopped);
    })().finally(() => {
      this.running = null;
    });
    return this.running;
  }

  private publish(rides: LoadedRide[], thresholds: Thresholds, pending: number): void {
    this.snapshot = { rides, thresholds, pending, version: this.snapshot.version + 1 };
    for (const l of this.listeners) l();
  }

  private tick(): Promise<void> {
    const defer = this.deps.defer ?? ((fn) => setImmediate(fn));
    return new Promise((resolve) => defer(resolve));
  }

  private async run(): Promise<void> {
    const { repo } = this.deps;
    const thresholds = this.deps.thresholds();
    const rows = repo.listRideLoads();
    const rides = rows.map((r) => toRide(r, r.cached));
    const stale: number[] = [];
    rows.forEach((r, i) => {
      if (!isFresh(r, thresholds)) stale.push(i);
    });
    stale.reverse(); // newest first
    this.publish(rides, thresholds, stale.length);

    for (let start = 0; start < stale.length; start += CHUNK) {
      if (this.stopped || this.again) return;
      if (start > 0) await this.tick();
      if (this.stopped || this.again) return;
      const chunk = stale.slice(start, start + CHUNK);
      const saves: SaveLoad[] = [];
      for (const i of chunk) {
        const row = rows[i]!;
        const indoor = isIndoor(row);
        const cache = new Map<StreamType, unknown>();
        const stream =
          row.streamsFetchedAt === null
            ? undefined
            : <K extends StreamType>(type: K): StreamValues[K] | undefined => {
                if (!cache.has(type)) cache.set(type, repo.readStream(row.id, type));
                return cache.get(type) as StreamValues[K] | undefined;
              };
        const l = rideLoad({
          indoor,
          movingTimeS: row.movingTimeS,
          avgHr: row.avgHr,
          stream,
          ftp: thresholds.ftp?.watts ?? null,
          lthr: thresholds.lthr?.bpm ?? null,
        });
        rides[i] = toRide(row, l);
        saves.push({
          activityId: row.id,
          ...l,
          ftp: indoor ? (thresholds.ftp?.watts ?? null) : null,
          lthr: thresholds.lthr?.bpm ?? null,
          streamsFetchedAt: row.streamsFetchedAt,
        });
      }
      repo.saveRideLoads(saves);
      this.publish([...rides], thresholds, Math.max(0, stale.length - start - chunk.length));
    }
  }
}
