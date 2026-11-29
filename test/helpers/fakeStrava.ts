import type { Athlete, SummaryActivity } from "../../src/api/types.js";
import { fakeFetch, json } from "./fakeFetch.js";
import { activity, athlete } from "./fixtures.js";

const epoch = (iso: string) => Math.floor(Date.parse(iso) / 1000);
const iso = (ms: number) => new Date(ms).toISOString().replace(/\.\d{3}Z$/, "Z");

/** `n` activities, one every `stepHours`, the newest starting at `newest`. */
export function history(
  n: number,
  opts: { newest?: string; stepHours?: number; firstId?: number; sport?: (i: number) => string } = {},
): SummaryActivity[] {
  const newest = Date.parse(opts.newest ?? "2026-11-27T08:00:00Z");
  const step = (opts.stepHours ?? 24) * 3_600_000;
  const firstId = opts.firstId ?? 1;
  return Array.from({ length: n }, (_, i) => {
    const start = iso(newest - i * step);
    return activity({
      id: firstId + i,
      name: `Activity ${firstId + i}`,
      sport_type: opts.sport?.(i) ?? "Ride",
      start_date: start,
      start_date_local: start,
    });
  });
}

export interface ListCall {
  before?: number;
  after?: number;
  page: number;
  perPage: number;
}

export interface FakeStravaOptions {
  /** Read usage reported in headers: [15-minute, daily] of 100/1000. */
  usage?: [number, number];
  /** Return a Response (or throw) to fail a list call; undefined lets it through. */
  fail?: (call: ListCall, n: number) => Response | undefined;
  athlete?: Athlete;
}

/**
 * A tiny in-memory Strava: `/athlete` and `/athlete/activities` with
 * before/after/page/per_page semantics (descending, ascending with `after`).
 */
export function fakeStrava(initial: SummaryActivity[], opts: FakeStravaOptions = {}) {
  const state = {
    activities: [...initial],
    calls: [] as ListCall[],
    usage: opts.usage ?? ([1, 1] as [number, number]),
    fail: opts.fail,
    athlete: opts.athlete ?? athlete(),
  };
  const headers = () => ({
    "X-ReadRateLimit-Limit": "100,1000",
    "X-ReadRateLimit-Usage": `${state.usage[0]},${state.usage[1]}`,
  });
  const fetch = fakeFetch((url) => {
    if (url.pathname.endsWith("/athlete")) return json(state.athlete, 200, headers());
    if (url.pathname.endsWith("/athlete/activities")) {
      const q = url.searchParams;
      const call: ListCall = {
        before: q.has("before") ? Number(q.get("before")) : undefined,
        after: q.has("after") ? Number(q.get("after")) : undefined,
        page: Number(q.get("page") ?? 1),
        perPage: Number(q.get("per_page") ?? 30),
      };
      state.calls.push(call);
      const failed = state.fail?.(call, state.calls.length);
      if (failed) return failed;
      let list = state.activities.filter(
        (a) =>
          (call.before === undefined || epoch(a.start_date) < call.before) &&
          (call.after === undefined || epoch(a.start_date) > call.after),
      );
      list.sort((a, b) =>
        call.after !== undefined ? epoch(a.start_date) - epoch(b.start_date) : epoch(b.start_date) - epoch(a.start_date),
      );
      list = list.slice((call.page - 1) * call.perPage, call.page * call.perPage);
      return json(list, 200, headers());
    }
    return json({ message: "not found" }, 404);
  });
  return { state, fetch };
}
