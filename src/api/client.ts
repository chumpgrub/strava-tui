import type { TokenManager } from "../auth/refresh.js";
import type { FetchFn } from "../auth/constants.js";
import { StravaError } from "./errors.js";
import type { Priority, RateLimiter } from "./rateLimit.js";
import {
  type Athlete,
  type AthleteZones,
  type DetailedActivity,
  type RawStreamSet,
  STREAM_TYPES,
  type StreamSet,
  type StreamType,
  type SummaryActivity,
} from "./types.js";

export const STRAVA_API_BASE = "https://www.strava.com/api/v3";
const TIMEOUT_MS = 30_000;
/** Delays before retry 1 and retry 2 (plus jitter). */
const BACKOFF_MS = [500, 1500] as const;

export interface RequestOptions {
  query?: Record<string, string | number | undefined>;
  priority?: Priority;
}

export interface ClientOptions {
  tokens: Pick<TokenManager, "getValidAccessToken" | "forceRefresh">;
  limiter: RateLimiter;
  fetch?: FetchFn;
  baseUrl?: string;
  sleep?: (ms: number) => Promise<void>;
  timeoutMs?: number;
}

const defaultSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/**
 * JSON reviver that keeps IDs too large for a JS number (segment efforts and
 * laps now exceed 2^53) as their exact decimal string instead of rounding them.
 */
function exactIds(key: string, value: unknown, context?: { source?: string }): unknown {
  if (key === "id" && typeof value === "number" && !Number.isSafeInteger(value) && context?.source) {
    return context.source;
  }
  return value;
}

export class StravaClient {
  private readonly fetch: FetchFn;
  private readonly baseUrl: string;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly timeoutMs: number;

  constructor(private readonly opts: ClientOptions) {
    this.fetch = opts.fetch ?? fetch;
    this.baseUrl = opts.baseUrl ?? STRAVA_API_BASE;
    this.sleep = opts.sleep ?? defaultSleep;
    this.timeoutMs = opts.timeoutMs ?? TIMEOUT_MS;
  }

  /** Authenticated GET with rate-limit budgeting, refresh-on-401 and retries. */
  async request<T>(path: string, options: RequestOptions = {}): Promise<T> {
    const priority = options.priority ?? "interactive";
    const url = new URL(this.baseUrl + path);
    for (const [k, v] of Object.entries(options.query ?? {})) {
      if (v !== undefined) url.searchParams.set(k, String(v));
    }

    let authRetried = false;
    let transientRetries = 0;

    for (;;) {
      this.opts.limiter.checkBudget(priority);
      const token = authRetried
        ? await this.opts.tokens.forceRefresh()
        : await this.opts.tokens.getValidAccessToken();

      let res: Response;
      try {
        res = await this.fetch(url, {
          headers: { authorization: `Bearer ${token}`, accept: "application/json" },
          signal: AbortSignal.timeout(this.timeoutMs),
        });
      } catch (err) {
        if (transientRetries < BACKOFF_MS.length) {
          await this.backoff(transientRetries++);
          continue;
        }
        throw new StravaError("network", { cause: err });
      }

      if (res.status === 429) {
        const resetAt = this.opts.limiter.recordRateLimited(res.headers);
        throw new StravaError("rate_limited", { status: 429, resetAt });
      }
      this.opts.limiter.record(res.headers);

      if (res.ok) return JSON.parse(await res.text(), exactIds) as T;

      if (res.status === 401) {
        if (!authRetried) {
          authRetried = true;
          continue;
        }
        throw new StravaError("unauthorized", { status: 401 });
      }
      if (res.status === 403) throw new StravaError("forbidden", { status: 403 });
      if (res.status === 404) throw new StravaError("not_found", { status: 404 });
      if (res.status >= 500) {
        if (transientRetries < BACKOFF_MS.length) {
          await this.backoff(transientRetries++);
          continue;
        }
        throw new StravaError("server_error", { status: res.status });
      }
      throw new StravaError("client_error", { status: res.status });
    }
  }

  private backoff(attempt: number): Promise<void> {
    const base = BACKOFF_MS[Math.min(attempt, BACKOFF_MS.length - 1)] ?? 1000;
    return this.sleep(base + Math.floor(Math.random() * 250));
  }

  getAthlete(opts: { priority?: Priority } = {}): Promise<Athlete> {
    return this.request<Athlete>("/athlete", opts);
  }

  /** One page of the athlete's activities. `before`/`after` are Unix seconds. */
  listActivities(
    params: { before?: number; after?: number; page?: number; perPage?: number } = {},
    opts: { priority?: Priority } = {},
  ): Promise<SummaryActivity[]> {
    return this.request<SummaryActivity[]>("/athlete/activities", {
      ...opts,
      query: { before: params.before, after: params.after, page: params.page, per_page: params.perPage },
    });
  }

  /** An activity's detail, with every segment effort. */
  getActivity(id: number, opts: { priority?: Priority } = {}): Promise<DetailedActivity> {
    return this.request<DetailedActivity>(`/activities/${id}`, { ...opts, query: { include_all_efforts: "true" } });
  }

  /** An activity's streams keyed by type; types Strava doesn't have are omitted. */
  async getActivityStreams(
    id: number,
    keys: readonly StreamType[] = STREAM_TYPES,
    opts: { priority?: Priority } = {},
  ): Promise<StreamSet> {
    const raw = await this.request<RawStreamSet>(`/activities/${id}/streams`, {
      ...opts,
      query: { keys: keys.join(","), key_by_type: "true" },
    });
    const out: Record<string, unknown[]> = {};
    for (const k of keys) {
      const s = raw?.[k];
      if (s && Array.isArray(s.data)) out[k] = s.data;
    }
    return out as StreamSet;
  }

  /** The athlete's heart-rate and power zones. */
  getZones(opts: { priority?: Priority } = {}): Promise<AthleteZones> {
    return this.request<AthleteZones>("/athlete/zones", opts);
  }
}
