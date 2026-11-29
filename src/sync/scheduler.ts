import type { Clock } from "../api/rateLimit.js";
import type { RunOptions, SyncEngine } from "./engine.js";

export interface Timers {
  set(fn: () => void, ms: number): unknown;
  clear(handle: unknown): void;
}

export const realTimers: Timers = {
  set: (fn, ms) => {
    const t = setTimeout(fn, ms);
    t.unref?.();
    return t;
  },
  clear: (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
};

/** What a trigger asks for; pending requests merge by taking the stronger of each. */
interface Request {
  full: boolean;
  interactive: boolean;
}

/** Resume a paused sync a little after the budget window resets. */
const RESUME_SLACK_MS = 5_000;

function toRunOptions(r: Request): RunOptions {
  // Backfill pages are always background inside the TUI; see ride-sync spec.
  return r.interactive
    ? { full: r.full, priority: "interactive", backfillPriority: "background" }
    : { full: r.full, priority: "background", backfillPriority: "background" };
}

/**
 * Drives the sync engine inside the TUI: launch, manual and interval triggers,
 * one run in flight plus at most one queued, and resume after a budget pause.
 */
export class SyncScheduler {
  private inFlight: Promise<void> | null = null;
  private pending: Request | null = null;
  private intervalTimer: unknown = null;
  private resumeTimer: unknown = null;
  private stopped = false;
  private readonly timers: Timers;

  constructor(
    private readonly deps: {
      engine: Pick<SyncEngine, "run">;
      intervalMinutes: number;
      clock: Clock;
      timers?: Timers;
      /** Called after each sync that completes (not paused or failed). */
      onSyncSuccess?: () => void;
    },
  ) {
    this.timers = deps.timers ?? realTimers;
  }

  /** Sync on launch (user-initiated). */
  launch(): void {
    this.trigger({ full: false, interactive: true });
  }

  /** The `r` key. */
  manual(): void {
    this.trigger({ full: false, interactive: true });
  }

  full(): void {
    this.trigger({ full: true, interactive: true });
  }

  stop(): void {
    this.stopped = true;
    this.clearTimers();
  }

  /** Resolves once nothing is running or queued (for tests and shutdown). */
  async idle(): Promise<void> {
    while (this.inFlight) await this.inFlight;
  }

  private clearTimers(): void {
    if (this.intervalTimer !== null) this.timers.clear(this.intervalTimer);
    if (this.resumeTimer !== null) this.timers.clear(this.resumeTimer);
    this.intervalTimer = this.resumeTimer = null;
  }

  private trigger(req: Request): void {
    if (this.stopped) return;
    if (this.inFlight) {
      this.pending = this.pending
        ? { full: this.pending.full || req.full, interactive: this.pending.interactive || req.interactive }
        : req;
      return;
    }
    this.clearTimers();
    this.start(req);
  }

  private start(req: Request): void {
    this.inFlight = (async () => {
      let pausedUntil: Date | undefined;
      try {
        const r = await this.deps.engine.run(toRunOptions(req));
        if (r.kind === "paused") pausedUntil = r.until;
        else this.deps.onSyncSuccess?.();
      } catch {
        // The engine has already moved its state to `error`; the next trigger retries.
      }
      this.inFlight = null;
      if (this.stopped) return;

      const next = this.pending;
      this.pending = null;
      if (next) {
        this.start(next);
      } else if (pausedUntil) {
        const ms = Math.max(0, pausedUntil.getTime() - this.deps.clock().getTime()) + RESUME_SLACK_MS;
        this.resumeTimer = this.timers.set(() => {
          this.resumeTimer = null;
          this.trigger(req);
        }, ms);
      } else if (this.deps.intervalMinutes > 0) {
        this.intervalTimer = this.timers.set(() => {
          this.intervalTimer = null;
          this.trigger({ full: false, interactive: false });
        }, this.deps.intervalMinutes * 60_000);
      }
    })();
  }
}
