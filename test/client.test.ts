import { describe, expect, test, vi } from "vitest";
import { StravaClient } from "../src/api/client.js";
import { isStravaError, StravaError } from "../src/api/errors.js";
import { RateLimiter } from "../src/api/rateLimit.js";
import { activity, athlete } from "./helpers/fixtures.js";
import { fakeFetch, json } from "./helpers/fakeFetch.js";

const NOW = new Date("2026-11-28T10:07:00Z");
const RL = { "X-ReadRateLimit-Limit": "100,1000", "X-ReadRateLimit-Usage": "10,100" };

function setup(handler: Parameters<typeof fakeFetch>[0]) {
  const f = fakeFetch(handler);
  const limiter = new RateLimiter(() => NOW);
  let n = 0;
  const tokens = {
    getValidAccessToken: vi.fn(async () => `tok-${n}`),
    forceRefresh: vi.fn(async () => `tok-${++n}`),
  };
  const sleep = vi.fn(async () => undefined);
  const client = new StravaClient({ tokens, limiter, fetch: f, sleep });
  return { f, limiter, tokens, sleep, client };
}

async function failure(p: Promise<unknown>): Promise<StravaError> {
  const err = await p.catch((e: unknown) => e);
  expect(err).toBeInstanceOf(StravaError);
  return err as StravaError;
}

describe("StravaClient", () => {
  test("fetches the athlete with a bearer token and records usage", async () => {
    const t = setup((url, init) => {
      expect(url.href).toBe("https://www.strava.com/api/v3/athlete");
      expect(new Headers(init.headers).get("authorization")).toBe("Bearer tok-0");
      return json(athlete(), 200, RL);
    });
    const a = await t.client.getAthlete();
    expect(a).toMatchObject({ id: 42, firstname: "Ada", lastname: "Lovelace", measurement_preference: "meters" });
    expect(t.limiter.current()?.read?.short.usage).toBe(10);
  });

  test("lists a page of activities", async () => {
    const t = setup((url) => {
      expect(url.pathname).toBe("/api/v3/athlete/activities");
      expect(url.searchParams.get("per_page")).toBe("200");
      expect(url.searchParams.get("page")).toBe("1");
      expect(url.searchParams.has("before")).toBe(false);
      return json([activity(), activity({ id: 124 })], 200, RL);
    });
    expect(await t.client.listActivities({ page: 1, perPage: 200 })).toHaveLength(2);
  });

  test("401 triggers one refresh and retry", async () => {
    let calls = 0;
    const t = setup((_u, init) => {
      calls++;
      const auth = new Headers(init.headers).get("authorization");
      return auth === "Bearer tok-1" ? json(athlete()) : json({}, 401);
    });
    await expect(t.client.getAthlete()).resolves.toMatchObject({ id: 42 });
    expect(calls).toBe(2);
    expect(t.tokens.forceRefresh).toHaveBeenCalledTimes(1);
  });

  test("401 twice fails with unauthorized", async () => {
    const t = setup(() => json({}, 401));
    expect((await failure(t.client.getAthlete())).kind).toBe("unauthorized");
    expect(t.f).toHaveBeenCalledTimes(2);
  });

  test("502 is retried twice then fails with server_error", async () => {
    const t = setup(() => json({}, 502));
    expect((await failure(t.client.getAthlete())).kind).toBe("server_error");
    expect(t.f).toHaveBeenCalledTimes(3);
    expect(t.sleep).toHaveBeenCalledTimes(2);
  });

  test("502 then success recovers", async () => {
    let n = 0;
    const t = setup(() => (n++ === 0 ? json({}, 502) : json(athlete())));
    await expect(t.client.getAthlete()).resolves.toMatchObject({ id: 42 });
  });

  test("network errors fail with kind network", async () => {
    const t = setup(() => {
      throw new TypeError("fetch failed");
    });
    expect((await failure(t.client.getAthlete())).kind).toBe("network");
    expect(t.f).toHaveBeenCalledTimes(3);
  });

  test.each([
    [403, "forbidden"],
    [404, "not_found"],
    [400, "client_error"],
  ])("HTTP %i maps to %s without retry", async (status, kind) => {
    const t = setup(() => json({}, status));
    expect((await failure(t.client.getAthlete())).kind).toBe(kind);
    expect(t.f).toHaveBeenCalledTimes(1);
  });

  test("429 locks: later calls fail without HTTP requests", async () => {
    const t = setup(() => json({}, 429, { "X-ReadRateLimit-Limit": "100,1000", "X-ReadRateLimit-Usage": "101,300" }));
    const first = await failure(t.client.getAthlete());
    expect(first.kind).toBe("rate_limited");
    expect(first.resetAt?.toISOString()).toBe("2026-11-28T10:15:00.000Z");
    const second = await failure(t.client.getAthlete());
    expect(second.kind).toBe("rate_limited");
    expect(t.f).toHaveBeenCalledTimes(1);
  });

  test("background request over budget sends nothing", async () => {
    const t = setup(() => json(athlete(), 200, { "X-ReadRateLimit-Limit": "100,1000", "X-ReadRateLimit-Usage": "85,300" }));
    await t.client.getAthlete();
    const err = await failure(t.client.getAthlete({ priority: "background" }));
    expect(isStravaError(err, "budget_exhausted")).toBe(true);
    expect(t.f).toHaveBeenCalledTimes(1);
    await expect(t.client.getAthlete({ priority: "interactive" })).resolves.toBeDefined();
  });

  test("not signed in propagates without HTTP", async () => {
    const t = setup(() => json(athlete()));
    t.tokens.getValidAccessToken.mockRejectedValueOnce(new StravaError("not_signed_in"));
    expect((await failure(t.client.getAthlete())).kind).toBe("not_signed_in");
    expect(t.f).not.toHaveBeenCalled();
  });
});

describe("StravaClient detail endpoints", () => {
  test("activity detail asks for all efforts", async () => {
    const t = setup((url) => {
      expect(url.pathname).toBe("/api/v3/activities/123");
      expect(url.searchParams.get("include_all_efforts")).toBe("true");
      return json({ ...activity(), segment_efforts: [], laps: [] }, 200, RL);
    });
    const d = await t.client.getActivity(123);
    expect(d.id).toBe(123);
    expect(d.laps).toEqual([]);
  });

  test("IDs too large for a JS number are kept exactly, as strings", async () => {
    const body = '{"id":123,"segment_efforts":[{"id":3562244551541219329,"segment":{"id":614}}],"laps":[{"id":12,"lap_index":1}]}';
    const t = setup(() => new Response(body, { status: 200, headers: { "content-type": "application/json", ...RL } }));
    const d = await t.client.getActivity(123);
    expect(d.id).toBe(123);
    expect(d.segment_efforts?.[0]!.id).toBe("3562244551541219329");
    expect(d.segment_efforts?.[0]!.segment.id).toBe(614);
    expect(d.laps?.[0]!.id).toBe(12);
  });

  test("streams are keyed by type and missing types are omitted", async () => {
    const t = setup((url) => {
      expect(url.pathname).toBe("/api/v3/activities/123/streams");
      expect(url.searchParams.get("keys")).toBe("time,heartrate,watts");
      expect(url.searchParams.get("key_by_type")).toBe("true");
      return json(
        {
          time: { data: [0, 1, 2], series_type: "distance", original_size: 3, resolution: "high" },
          heartrate: { data: [100, 101, 102] },
        },
        200,
        RL,
      );
    });
    const s = await t.client.getActivityStreams(123, ["time", "heartrate", "watts"]);
    expect(s).toEqual({ time: [0, 1, 2], heartrate: [100, 101, 102] });
    expect("watts" in s).toBe(false);
  });

  test("zones, with priority passed through to the budget check", async () => {
    const t = setup((url) => {
      if (url.pathname.endsWith("/athlete")) return json(athlete(), 200, { "X-ReadRateLimit-Limit": "100,1000", "X-ReadRateLimit-Usage": "85,300" });
      expect(url.pathname).toBe("/api/v3/athlete/zones");
      return json({ heart_rate: { custom_zones: false, zones: [{ min: 0, max: 120 }, { min: 120, max: -1 }] } }, 200, RL);
    });
    await t.client.getAthlete();
    expect(isStravaError(await failure(t.client.getZones({ priority: "background" })), "budget_exhausted")).toBe(true);
    expect(isStravaError(await failure(t.client.getActivity(1, { priority: "background" })), "budget_exhausted")).toBe(true);
    const z = await t.client.getZones({ priority: "interactive" });
    expect(z.heart_rate?.zones).toHaveLength(2);
  });
});
