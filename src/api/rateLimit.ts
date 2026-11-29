import { StravaError } from "./errors.js";

export type Priority = "interactive" | "background";

export interface Counter {
  limit: number;
  usage: number;
}

export interface LimitPair {
  /** 15-minute window */
  short: Counter;
  daily: Counter;
}

export interface Snapshot {
  overall?: LimitPair;
  read?: LimitPair;
  /** ISO timestamp of the response the snapshot came from */
  recordedAt: string;
  /** ISO timestamp until which all requests are blocked (after a 429) */
  lockedUntil?: string;
}

export interface UsageStore {
  load(): string | undefined;
  save(json: string): void;
}

export type Clock = () => Date;

/** Background requests are refused at or above this fraction of a limit. */
export const BUDGET_THRESHOLD = 0.8;

const QUARTER_MS = 15 * 60 * 1000;

export function nextQuarterHour(t: Date): Date {
  return new Date(Math.floor(t.getTime() / QUARTER_MS) * QUARTER_MS + QUARTER_MS);
}

export function nextUtcMidnight(t: Date): Date {
  return new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate() + 1));
}

function parsePair(limit: string | null, usage: string | null): LimitPair | undefined {
  if (!limit || !usage) return undefined;
  const [ls, ld] = limit.split(",").map((s) => Number(s.trim()));
  const [us, ud] = usage.split(",").map((s) => Number(s.trim()));
  if (![ls, ld, us, ud].every((n) => n !== undefined && Number.isFinite(n))) return undefined;
  return { short: { limit: ls!, usage: us! }, daily: { limit: ld!, usage: ud! } };
}

/** Parse Strava's rate-limit headers. Returns undefined when none are present. */
export function parseHeaders(headers: Headers, now: Date): Snapshot | undefined {
  const overall = parsePair(headers.get("x-ratelimit-limit"), headers.get("x-ratelimit-usage"));
  const read = parsePair(headers.get("x-readratelimit-limit"), headers.get("x-readratelimit-usage"));
  if (!overall && !read) return undefined;
  return { overall, read, recordedAt: now.toISOString() };
}

function rollPair(pair: LimitPair | undefined, recorded: Date, now: Date): LimitPair | undefined {
  if (!pair) return undefined;
  const shortReset = now.getTime() >= nextQuarterHour(recorded).getTime();
  const dailyReset = now.getTime() >= nextUtcMidnight(recorded).getTime();
  return {
    short: { limit: pair.short.limit, usage: shortReset ? 0 : pair.short.usage },
    daily: { limit: pair.daily.limit, usage: dailyReset ? 0 : pair.daily.usage },
  };
}

/** The snapshot as it applies at `now`: windows that have rolled over read as 0. */
export function effectiveUsage(snapshot: Snapshot, now: Date): Snapshot {
  const recorded = new Date(snapshot.recordedAt);
  const locked = snapshot.lockedUntil && now.getTime() < new Date(snapshot.lockedUntil).getTime();
  return {
    overall: rollPair(snapshot.overall, recorded, now),
    read: rollPair(snapshot.read, recorded, now),
    recordedAt: snapshot.recordedAt,
    lockedUntil: locked ? snapshot.lockedUntil : undefined,
  };
}

/** Limits used for budgeting: read limits when known (we only make GETs), else overall. */
export function budgetPair(snapshot: Snapshot): LimitPair | undefined {
  return snapshot.read ?? snapshot.overall;
}

const ratio = (c: Counter) => (c.limit > 0 ? c.usage / c.limit : 0);

export class RateLimiter {
  private snapshot: Snapshot | undefined;
  private readonly listeners = new Set<() => void>();

  constructor(
    private readonly clock: Clock = () => new Date(),
    private readonly store?: UsageStore,
  ) {
    const saved = store?.load();
    if (saved) {
      try {
        this.snapshot = JSON.parse(saved) as Snapshot;
      } catch {
        this.snapshot = undefined;
      }
    }
  }

  /** Latest raw snapshot (stable reference between changes, for useSyncExternalStore). */
  getSnapshot = (): Snapshot | undefined => this.snapshot;

  /** Snapshot with rolled-over windows zeroed. */
  current(): Snapshot | undefined {
    return this.snapshot && effectiveUsage(this.snapshot, this.clock());
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  /** Throws if a request with this priority must not be sent now. */
  checkBudget(priority: Priority): void {
    const snap = this.current();
    if (!snap) return;
    if (snap.lockedUntil) {
      throw new StravaError("rate_limited", { resetAt: new Date(snap.lockedUntil) });
    }
    if (priority === "background") {
      const pair = budgetPair(snap);
      if (pair) {
        const daily = ratio(pair.daily) >= BUDGET_THRESHOLD;
        if (daily || ratio(pair.short) >= BUDGET_THRESHOLD) {
          const now = this.clock();
          throw new StravaError("budget_exhausted", { resetAt: daily ? nextUtcMidnight(now) : nextQuarterHour(now) });
        }
      }
    }
  }

  /** Record usage from a Strava response. */
  record(headers: Headers): void {
    const parsed = parseHeaders(headers, this.clock());
    if (!parsed) return;
    // keep an active lock across newer responses
    const lock = this.current()?.lockedUntil;
    this.update({ ...parsed, lockedUntil: lock });
  }

  /** Record a 429 and block all requests until the relevant window resets. */
  recordRateLimited(headers: Headers): Date {
    const now = this.clock();
    const parsed = parseHeaders(headers, now);
    const base: Snapshot = parsed ?? this.snapshot ?? { recordedAt: now.toISOString() };
    const pair = parsed ? budgetPair(parsed) : undefined;
    const overDaily =
      (pair && pair.daily.usage >= pair.daily.limit) ||
      (parsed?.overall && parsed.overall.daily.usage >= parsed.overall.daily.limit);
    const resetAt = overDaily ? nextUtcMidnight(now) : nextQuarterHour(now);
    this.update({ ...base, lockedUntil: resetAt.toISOString() });
    return resetAt;
  }

  private update(snapshot: Snapshot): void {
    this.snapshot = snapshot;
    this.store?.save(JSON.stringify(snapshot));
    for (const l of this.listeners) l();
  }
}
