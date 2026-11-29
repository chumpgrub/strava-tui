import type { StravaClient } from "../api/client.js";
import { isStravaError } from "../api/errors.js";
import type { Clock, Priority } from "../api/rateLimit.js";
import type { StreamSet } from "../api/types.js";
import type { Repo } from "../db/repo.js";

/** Recent rides get their detail refreshed when reopened, to catch late segment matching and edits. */
export const REFRESH_WINDOW_MS = 7 * 24 * 3600_000;
export const REFRESH_AFTER_MS = 3600_000;
export const PREFETCH_COUNT = 20;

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
}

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

  constructor(
    private readonly deps: {
      repo: Repo;
      client: Client;
      clock: Clock;
      /** Called after a ride is removed because Strava no longer has it. */
      onRideRemoved?: (id: number) => void;
    },
  ) {}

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

  /** Fetch what the ride lacks (or everything, with `force`). Shares an in-flight fetch for the same ride. */
  load(id: number, opts: LoadOptions): Promise<void> {
    const existing = this.inFlight.get(id);
    if (existing) return existing;
    const needs = opts.force ? { detail: true, streams: true, refresh: false } : this.needs(id);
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
}
