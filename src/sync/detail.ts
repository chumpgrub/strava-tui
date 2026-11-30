import type { StravaClient } from "../api/client.js";
import { isStravaError } from "../api/errors.js";
import type { Clock, Priority } from "../api/rateLimit.js";
import type { StreamSet } from "../api/types.js";
import type { Repo } from "../db/repo.js";
import { realTimers, type Timers } from "./scheduler.js";

/** Recent rides get their detail refreshed when reopened, to catch late segment matching and edits. */
export const REFRESH_WINDOW_MS = 7 * 24 * 3600_000;
export const REFRESH_AFTER_MS = 3600_000;
export const PREFETCH_COUNT = 20;
/** Rides the backfill asks the store for at a time. */
export const BACKFILL_BATCH = 50;
/** Resume a paused backfill a little after the rate-limit window resets. */
const RESUME_SLACK_MS = 5_000;
/** When a refusal carries no reset time, try again after this long. */
const RESUME_FALLBACK_MS = 15 * 60_000;

export interface DetailStatus {
  loading: boolean;
  /** The last interactive load's failure; cleared by a successful load. */
  error?: unknown;
  /** Strava says the ride no longer exists; it has been removed from the cache. */
  deleted?: boolean;
}

export interface LoadOptions {
  priority: Priority;
  /** Refetch detail and streams whatever is cached (the `r` key). */
  force?: boolean;
  /** Fetch only the streams, if they aren't cached (the stream backfill). */
  streamsOnly?: boolean;
  /** Fetch only the detail, if it isn't cached, without a refresh (the detail backfill). */
  detailOnly?: boolean;
}

type BackfillPhase = "streams" | "detail";

type Client = Pick<StravaClient, "getActivity" | "getActivityStreams">;

/** What a ride needs from Strava right now. */
export interface FetchNeeds {
  detail: boolean;
  streams: boolean;
  /** True when the detail is cached but due a refresh. */
  refresh: boolean;
}

const IDLE: DetailStatus = { loading: false };

/**
 * Fetches ride detail and streams into the store, for the ride screen and the
 * background prefetch alike. At most one fetch per ride is in flight.
 */
export class DetailService {
  private readonly inFlight = new Map<number, Promise<void>>();
  private readonly status = new Map<number, DetailStatus>();
  private readonly listeners = new Set<(id: number) => void>();
  private prefetching: Promise<void> | null = null;
  private backfilling: Promise<void> | null = null;
  private resumeTimer: unknown = null;
  /** Rides that failed for a reason of their own, per backfill phase; not retried this session. */
  private readonly skipped: Record<BackfillPhase, Set<number>> = { streams: new Set(), detail: new Set() };
  private stopped = false;
  private readonly timers: Timers;

  constructor(
    private readonly deps: {
      repo: Repo;
      client: Client;
      clock: Clock;
      /** Called after a ride is removed because Strava no longer has it. */
      onRideRemoved?: (id: number) => void;
      /** Timers for resuming the backfill (tests pass fakes). */
      timers?: Timers;
    },
  ) {
    this.timers = deps.timers ?? realTimers;
  }

  subscribe = (listener: (id: number) => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getStatus(id: number): DetailStatus {
    return this.status.get(id) ?? IDLE;
  }

  isLoading(id: number): boolean {
    return this.inFlight.has(id);
  }

  private setStatus(id: number, s: DetailStatus): void {
    this.status.set(id, s);
    for (const l of this.listeners) l(id);
  }

  needs(id: number): FetchNeeds {
    const d = this.deps.repo.getActivityDetail(id);
    if (!d) return { detail: false, streams: false, refresh: false };
    const now = this.deps.clock().getTime();
    const recent = now - Date.parse(d.ride.startDateUtc) < REFRESH_WINDOW_MS;
    const stale = d.detailFetchedAt !== null && now - Date.parse(d.detailFetchedAt) > REFRESH_AFTER_MS;
    const refresh = d.detail !== null && recent && stale;
    return { detail: d.detail === null || refresh, streams: d.streamsFetchedAt === null, refresh };
  }

  private detailOnlyNeeds(id: number): FetchNeeds {
    const d = this.deps.repo.getActivityDetail(id);
    return { detail: d !== undefined && d.detail === null, streams: false, refresh: false };
  }

  /** Fetch what the ride lacks (or everything, with `force`). Shares an in-flight fetch for the same ride. */
  load(id: number, opts: LoadOptions): Promise<void> {
    const existing = this.inFlight.get(id);
    if (existing) return existing;
    const needs = opts.force
      ? { detail: true, streams: true, refresh: false }
      : opts.streamsOnly
        ? { ...this.needs(id), detail: false, refresh: false }
        : opts.detailOnly
          ? this.detailOnlyNeeds(id)
          : this.needs(id);
    if (!needs.detail && !needs.streams) return Promise.resolve();

    const p = this.fetch(id, needs, opts).then(
      (deleted) => {
        this.inFlight.delete(id);
        this.setStatus(id, deleted ? { loading: false, deleted: true } : { loading: false });
      },
      (err: unknown) => {
        // Out of flight before listeners hear about it, so they see the final state.
        this.inFlight.delete(id);
        // Background failures are not the user's concern; the screen retries on open.
        this.setStatus(id, opts.priority === "interactive" ? { loading: false, error: err } : { loading: false });
        throw err;
      },
    );
    this.inFlight.set(id, p);
    this.setStatus(id, { ...this.getStatus(id), loading: true });
    return p;
  }

  /**
   * What the ride screen calls on open: wait for any in-flight fetch, then load
   * whatever is still missing (or stale) with interactive priority.
   */
  async ensure(id: number): Promise<void> {
    const existing = this.inFlight.get(id);
    if (existing) await existing.catch(() => undefined);
    if (this.getStatus(id).deleted) return;
    await this.load(id, { priority: "interactive" }).catch(() => undefined);
  }

  /** Fetch and save; resolves true when Strava no longer has the ride (it has been removed). */
  private async fetch(id: number, needs: FetchNeeds, opts: LoadOptions): Promise<boolean> {
    const { client, repo } = this.deps;
    const [detail, streams] = await Promise.allSettled([
      needs.detail ? client.getActivity(id, { priority: opts.priority }) : Promise.resolve(undefined),
      needs.streams
        ? client.getActivityStreams(id, undefined, { priority: opts.priority }).catch((err: unknown) => {
            // Manual activities have no streams: Strava answers 404.
            if (isStravaError(err, "not_found")) return {} as StreamSet;
            throw err;
          })
        : Promise.resolve(undefined),
    ]);

    if (detail.status === "rejected" && isStravaError(detail.reason, "not_found")) {
      repo.deleteRide(id);
      this.deps.onRideRemoved?.(id);
      return true;
    }

    // Keep whatever arrived, so a retry only asks for the rest.
    repo.transaction(() => {
      if (detail.status === "fulfilled" && detail.value) repo.saveActivityDetail(id, detail.value);
      if (streams.status === "fulfilled" && streams.value) repo.saveStreams(id, streams.value);
    });

    const failure = detail.status === "rejected" ? detail.reason : streams.status === "rejected" ? streams.reason : undefined;
    if (failure !== undefined) throw failure;
    return false;
  }

  /**
   * Fetch detail and streams for the rides lacking them among the most recent,
   * one at a time in the background. Stops when the budget runs low.
   */
  prefetch(count = PREFETCH_COUNT): Promise<void> {
    if (this.prefetching) return this.prefetching;
    this.prefetching = (async () => {
      for (const id of this.deps.repo.recentRidesLackingDetail(count)) {
        try {
          await this.load(id, { priority: "background" });
        } catch (err) {
          if (
            isStravaError(err, "budget_exhausted") ||
            isStravaError(err, "rate_limited") ||
            isStravaError(err, "not_signed_in") ||
            isStravaError(err, "unauthorized") ||
            isStravaError(err, "network")
          ) {
            return;
          }
          // Anything else is specific to that ride; carry on with the next.
        }
      }
    })().finally(() => {
      this.prefetching = null;
    });
    return this.prefetching;
  }

  /** True while the backfill is fetching (not while it waits for a window to reset). */
  isBackfilling(): boolean {
    return this.backfilling !== null;
  }

  /**
   * Fetch, one ride at a time in the background, newest first: first the
   * streams (not the detail) of every cached ride lacking them, then, once
   * none is left, the detail (not the streams) of every ride lacking it. Stops
   * at the rate-limit budget and resumes once the window resets; stops when
   * offline or signed out until called again (after the next sync); skips
   * rides that fail for other reasons for the rest of the session. One run at
   * a time.
   */
  backfill(): Promise<void> {
    if (this.backfilling) return this.backfilling;
    if (this.stopped) return Promise.resolve();
    this.clearResume();
    this.backfilling = (async () => {
      for (const phase of ["streams", "detail"] as const) {
        if (!(await this.backfillPhase(phase))) return;
      }
    })().finally(() => {
      this.backfilling = null;
    });
    return this.backfilling;
  }

  /** Work through one phase; false when the run must stop (paused, offline, stopped). */
  private async backfillPhase(phase: BackfillPhase): Promise<boolean> {
    const { repo } = this.deps;
    const skipped = this.skipped[phase];
    const tried = new Set<number>();
    const lacking = (n: number) => (phase === "streams" ? repo.ridesLackingStreams(n) : repo.ridesLackingDetail(n));
    const opts: LoadOptions =
      phase === "streams" ? { priority: "background", streamsOnly: true } : { priority: "background", detailOnly: true };
    for (;;) {
      const exclude = skipped.size + tried.size;
      const ids = lacking(BACKFILL_BATCH + exclude)
        .filter((id) => !skipped.has(id) && !tried.has(id))
        .slice(0, BACKFILL_BATCH);
      if (ids.length === 0) return true;
      for (const id of ids) {
        if (this.stopped) return false;
        tried.add(id);
        try {
          await this.load(id, opts);
        } catch (err) {
          if (isStravaError(err, "budget_exhausted") || isStravaError(err, "rate_limited")) {
            this.scheduleResume(err.resetAt);
            return false;
          }
          if (isStravaError(err, "network") || isStravaError(err, "not_signed_in") || isStravaError(err, "unauthorized")) {
            return false;
          }
          skipped.add(id);
        }
      }
    }
  }

  /** Stop the backfill and any pending resume (shutdown). */
  stop(): void {
    this.stopped = true;
    this.clearResume();
  }

  private scheduleResume(resetAt: Date | undefined): void {
    if (this.stopped) return;
    const ms = resetAt
      ? Math.max(0, resetAt.getTime() - this.deps.clock().getTime()) + RESUME_SLACK_MS
      : RESUME_FALLBACK_MS;
    this.clearResume();
    this.resumeTimer = this.timers.set(() => {
      this.resumeTimer = null;
      void this.backfill();
    }, ms);
  }

  private clearResume(): void {
    if (this.resumeTimer !== null) this.timers.clear(this.resumeTimer);
    this.resumeTimer = null;
  }
}
