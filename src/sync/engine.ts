import type { StravaClient } from "../api/client.js";
import { isStravaError, type StravaErrorKind } from "../api/errors.js";
import type { Clock, Priority } from "../api/rateLimit.js";
import type { SummaryActivity } from "../api/types.js";
import { isRide, type Repo } from "../db/repo.js";

export const PER_PAGE = 200;
/** Incremental syncs re-fetch this far back, to catch late uploads, edits and deletions. */
export const OVERLAP_S = 7 * 24 * 3600;

export const KEY_BACKFILL_BEFORE = "backfill.before";
export const KEY_BACKFILL_COMPLETE = "backfill.complete";
export const KEY_LAST_SUCCESS = "sync.last_success_at";

export type SyncPhase = "backfill" | "incremental" | "full";

export interface SyncOutcome {
  added: number;
  updated: number;
  removed: number;
  finishedAt: string;
}

export interface SyncState {
  status: "idle" | "syncing" | "paused" | "error";
  phase?: SyncPhase;
  /** Pages fetched in the current (or last) run. */
  pages: number;
  /** Rides stored (new or updated) in the current (or last) run. */
  stored: number;
  /** While paused: when the budget window resets (ISO). */
  until?: string;
  error?: { kind: StravaErrorKind | "unknown"; message: string; resetAt?: string };
  lastSuccessAt?: string;
  lastOutcome?: SyncOutcome;
  /** Bumped whenever cached rides change, so views can re-query. */
  dataVersion: number;
}

export interface RunOptions {
  full?: boolean;
  /** Priority for incremental and full-sync requests. */
  priority: Priority;
  /** Priority for backfill pages (defaults to `priority`). */
  backfillPriority?: Priority;
}

export type RunResult = { kind: "done"; outcome: SyncOutcome } | { kind: "paused"; until: Date };

type Client = Pick<StravaClient, "listActivities">;

interface RunContext {
  /** Ride ids already saved in this run (so counts are per unique ride). */
  saved: Set<number>;
  added: number;
  updated: number;
  removed: number;
}

const epoch = (iso: string): number => Math.floor(Date.parse(iso) / 1000);
const isoFromEpoch = (s: number): string => new Date(s * 1000).toISOString().replace(/\.\d{3}Z$/, "Z");

/** Pulls ride summaries from Strava into the local store. One run at a time. */
export class SyncEngine {
  private state: SyncState;
  private readonly listeners = new Set<() => void>();
  private running = false;

  constructor(
    private readonly deps: { repo: Repo; client: Client; clock: Clock },
  ) {
    this.state = {
      status: "idle",
      pages: 0,
      stored: 0,
      lastSuccessAt: deps.repo.getSyncState(KEY_LAST_SUCCESS),
      dataVersion: 0,
    };
  }

  getState = (): SyncState => this.state;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  isRunning(): boolean {
    return this.running;
  }

  /** Tell views that cached rides changed outside a sync (e.g. a ride found deleted). */
  notifyRidesChanged(): void {
    this.set({ dataVersion: this.state.dataVersion + 1 });
  }

  isBackfillComplete(): boolean {
    return this.deps.repo.getSyncState(KEY_BACKFILL_COMPLETE) === "1";
  }

  private set(patch: Partial<SyncState>): void {
    this.state = { ...this.state, ...patch };
    for (const l of this.listeners) l();
  }

  /**
   * Run one sync. Resolves `done` or `paused` (background budget exhausted;
   * progress is kept, run again after `until`). Other failures reject, after
   * moving the state to `error`.
   */
  async run(opts: RunOptions): Promise<RunResult> {
    if (this.running) throw new Error("A sync is already running");
    this.running = true;
    const ctx: RunContext = { saved: new Set(), added: 0, updated: 0, removed: 0 };
    this.set({ status: "syncing", pages: 0, stored: 0, until: undefined, error: undefined });
    try {
      if (opts.full) {
        await this.full(opts.priority, ctx);
      } else {
        if (!this.isBackfillComplete()) await this.backfill(opts.backfillPriority ?? opts.priority, ctx);
        await this.incremental(opts.priority, ctx);
      }
      const finishedAt = this.deps.clock().toISOString();
      this.deps.repo.setSyncState(KEY_LAST_SUCCESS, finishedAt);
      const outcome: SyncOutcome = { added: ctx.added, updated: ctx.updated, removed: ctx.removed, finishedAt };
      this.set({ status: "idle", phase: undefined, lastSuccessAt: finishedAt, lastOutcome: outcome });
      return { kind: "done", outcome };
    } catch (err) {
      if (isStravaError(err, "budget_exhausted")) {
        const until = err.resetAt ?? new Date(this.deps.clock().getTime() + 15 * 60_000);
        this.set({ status: "paused", until: until.toISOString() });
        return { kind: "paused", until };
      }
      this.set({
        status: "error",
        error: {
          kind: isStravaError(err) ? err.kind : "unknown",
          message: (err as Error)?.message ?? String(err),
          resetAt: isStravaError(err) ? err.resetAt?.toISOString() : undefined,
        },
      });
      throw err;
    } finally {
      this.running = false;
    }
  }

  /** Save a page's rides (once per ride per run) and report progress. */
  private savePage(page: readonly SummaryActivity[], ctx: RunContext, extra?: () => void): void {
    const fresh = page.filter((a) => !ctx.saved.has(a.id));
    const counts = this.deps.repo.transaction(() => {
      const c = this.deps.repo.upsertActivities(fresh);
      extra?.();
      return c;
    });
    for (const a of fresh) ctx.saved.add(a.id);
    ctx.added += counts.added;
    ctx.updated += counts.updated;
    const changed = counts.added + counts.updated > 0;
    this.set({
      pages: this.state.pages + 1,
      stored: ctx.added + ctx.updated,
      dataVersion: changed ? this.state.dataVersion + 1 : this.state.dataVersion,
    });
  }

  private removed(n: number, ctx: RunContext): void {
    ctx.removed += n;
    if (n > 0) this.set({ dataVersion: this.state.dataVersion + 1 });
  }

  /**
   * Next `before` cursor: the oldest start (of any sport) plus one second, since
   * several activities can share a start second. Always moves backwards.
   */
  private static nextBefore(page: readonly SummaryActivity[], before: number | undefined): number {
    const oldest = Math.min(...page.map((a) => epoch(a.start_date)));
    let next = oldest + 1;
    if (before !== undefined && next >= before) next = before - 1;
    return next;
  }

  private async backfill(priority: Priority, ctx: RunContext): Promise<void> {
    const { repo, client } = this.deps;
    this.set({ phase: "backfill" });
    const saved = repo.getSyncState(KEY_BACKFILL_BEFORE);
    let before = saved === undefined ? undefined : Number(saved);
    for (;;) {
      const page = await client.listActivities({ before, perPage: PER_PAGE }, { priority });
      // A short page is the last one.
      const last = page.length < PER_PAGE;
      const next = page.length > 0 ? SyncEngine.nextBefore(page, before) : before;
      this.savePage(page, ctx, () => {
        if (next !== undefined) repo.setSyncState(KEY_BACKFILL_BEFORE, String(next));
        if (last) repo.setSyncState(KEY_BACKFILL_COMPLETE, "1");
      });
      if (last) return;
      before = next;
    }
  }

  private async incremental(priority: Priority, ctx: RunContext): Promise<void> {
    const { repo, client } = this.deps;
    this.set({ phase: "incremental" });
    const latest = repo.latestStartUtc();
    const after = latest === undefined ? undefined : epoch(latest) - OVERLAP_S;
    const seen = new Set<number>();
    for (let page = 1; ; page++) {
      const list = await client.listActivities({ after, page, perPage: PER_PAGE }, { priority });
      // Only rides count as kept: an activity changed to another sport must go.
      for (const a of list) if (isRide(a.sport_type)) seen.add(a.id);
      this.savePage(list, ctx);
      if (list.length < PER_PAGE) break;
    }
    // Every page of the window succeeded: whatever Strava didn't return is gone.
    this.removed(repo.deleteRidesInWindow(after === undefined ? null : isoFromEpoch(after), seen), ctx);
  }

  private async full(priority: Priority, ctx: RunContext): Promise<void> {
    const { repo, client } = this.deps;
    this.set({ phase: "full" });
    const cachedBefore = repo.countActivities();
    const seen = new Set<number>();
    let before: number | undefined;
    let nonEmpty = false;
    for (;;) {
      const page = await client.listActivities({ before, perPage: PER_PAGE }, { priority });
      if (page.length > 0) nonEmpty = true;
      for (const a of page) if (isRide(a.sport_type)) seen.add(a.id);
      this.savePage(page, ctx);
      if (page.length < PER_PAGE) break;
      before = SyncEngine.nextBefore(page, before);
    }
    // Guard: an empty history while rides are cached is more likely a Strava
    // hiccup than a wiped account, so keep everything.
    if (nonEmpty || cachedBefore === 0) this.removed(repo.deleteRidesInWindow(null, seen), ctx);
    repo.setSyncState(KEY_BACKFILL_COMPLETE, "1");
  }
}
