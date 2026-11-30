import path from "node:path";
import { describe, expect, test, vi } from "vitest";
import { StravaError } from "../src/api/errors.js";
import type { DetailedActivity, StreamSet } from "../src/api/types.js";
import { openDatabase } from "../src/db/open.js";
import { Repo } from "../src/db/repo.js";
import { DetailService } from "../src/sync/detail.js";
import { SyncScheduler } from "../src/sync/scheduler.js";
import { detail, streams } from "./helpers/detail.js";
import { activity } from "./helpers/fixtures.js";
import { tmpDir } from "./helpers/tmp.js";

const NOW = new Date("2026-11-28T12:00:00Z");
const RECENT = "2026-11-27T08:00:00Z";
const OLD = "2026-10-20T08:00:00Z";

function setup(opts: { now?: () => Date } = {}) {
  let now = NOW;
  const clock = opts.now ?? (() => now);
  const repo = new Repo(openDatabase(path.join(tmpDir(), "strava.db")), clock);
  const client = {
    getActivity: vi.fn(async (id: number, _o?: unknown): Promise<DetailedActivity> => detail({ id })),
    getActivityStreams: vi.fn(async (_id: number, _k?: unknown, _o?: unknown): Promise<StreamSet> => streams(60)),
  };
  const removed = vi.fn();
  const svc = new DetailService({ repo, client, clock, onRideRemoved: removed });
  return { repo, client, svc, removed, setNow: (d: Date) => (now = d) };
}

const ride = (id: number, start: string) => activity({ id, start_date: start, start_date_local: start });

describe("DetailService", () => {
  test("first open sends one detail and one streams request, interactively", async () => {
    const t = setup();
    t.repo.upsertActivity(ride(1, OLD));
    await t.svc.ensure(1);
    expect(t.client.getActivity).toHaveBeenCalledTimes(1);
    expect(t.client.getActivity.mock.calls[0]![1]).toEqual({ priority: "interactive" });
    expect(t.client.getActivityStreams).toHaveBeenCalledTimes(1);
    expect(t.client.getActivityStreams.mock.calls[0]![2]).toEqual({ priority: "interactive" });
    const d = t.repo.getActivityDetail(1)!;
    expect(d.detail).not.toBeNull();
    expect(d.streamTypes).toContain("heartrate");
  });

  test("a failed open reports the error with loading finished, as listeners see it", async () => {
    const t = setup();
    t.repo.upsertActivity(ride(1, OLD));
    t.client.getActivity.mockRejectedValueOnce(new StravaError("network"));
    const seen: { loading: boolean; error: unknown }[] = [];
    t.svc.subscribe(() => seen.push({ loading: t.svc.isLoading(1), error: t.svc.getStatus(1).error }));
    await t.svc.ensure(1);
    expect(seen.at(-1)).toEqual({ loading: false, error: expect.any(StravaError) });
  });

  test("an unexpected save failure still ends loading with an error", async () => {
    const t = setup();
    t.repo.upsertActivity(ride(1, OLD));
    vi.spyOn(t.repo, "saveActivityDetail").mockImplementation(() => {
      throw new RangeError("boom");
    });
    await t.svc.ensure(1);
    expect(t.svc.isLoading(1)).toBe(false);
    expect(t.svc.getStatus(1)).toMatchObject({ loading: false, error: expect.any(RangeError) });
  });

  test("a cached ride older than 7 days costs nothing to reopen", async () => {
    const t = setup();
    t.repo.upsertActivity(ride(1, OLD));
    await t.svc.ensure(1);
    t.setNow(new Date(NOW.getTime() + 24 * 3600_000));
    await t.svc.ensure(1);
    expect(t.client.getActivity).toHaveBeenCalledTimes(1);
    expect(t.client.getActivityStreams).toHaveBeenCalledTimes(1);
  });

  test("a recent ride is refreshed (detail only) when its detail is over an hour old", async () => {
    const t = setup();
    t.repo.upsertActivity(ride(1, RECENT));
    await t.svc.ensure(1);
    t.setNow(new Date(NOW.getTime() + 30 * 60_000));
    await t.svc.ensure(1);
    expect(t.client.getActivity).toHaveBeenCalledTimes(1);
    t.setNow(new Date(NOW.getTime() + 3 * 3600_000));
    expect(t.svc.needs(1)).toMatchObject({ detail: true, streams: false, refresh: true });
    await t.svc.ensure(1);
    expect(t.client.getActivity).toHaveBeenCalledTimes(2);
    expect(t.client.getActivityStreams).toHaveBeenCalledTimes(1);
  });

  test("a failed refresh keeps the cached detail", async () => {
    const t = setup();
    t.repo.upsertActivity(ride(1, RECENT));
    await t.svc.ensure(1);
    t.setNow(new Date(NOW.getTime() + 3 * 3600_000));
    t.client.getActivity.mockRejectedValueOnce(new StravaError("network"));
    await t.svc.ensure(1);
    expect(t.repo.getActivityDetail(1)!.detail?.device_name).toBe("Garmin Edge 840");
  });

  test("force refetches both, whatever is cached", async () => {
    const t = setup();
    t.repo.upsertActivity(ride(1, OLD));
    await t.svc.ensure(1);
    await t.svc.load(1, { priority: "interactive", force: true });
    expect(t.client.getActivity).toHaveBeenCalledTimes(2);
    expect(t.client.getActivityStreams).toHaveBeenCalledTimes(2);
  });

  test("streams 404 is cached as no streams and not requested again", async () => {
    const t = setup();
    t.repo.upsertActivity(ride(1, OLD));
    t.client.getActivityStreams.mockRejectedValueOnce(new StravaError("not_found"));
    await t.svc.ensure(1);
    const d = t.repo.getActivityDetail(1)!;
    expect(d.streamsFetchedAt).not.toBeNull();
    expect(d.streamTypes).toEqual([]);
    await t.svc.ensure(1);
    expect(t.client.getActivityStreams).toHaveBeenCalledTimes(1);
  });

  test("detail 404 removes the ride", async () => {
    const t = setup();
    t.repo.upsertActivity(ride(1, OLD));
    t.client.getActivity.mockRejectedValueOnce(new StravaError("not_found"));
    await t.svc.ensure(1);
    expect(t.repo.getActivity(1)).toBeUndefined();
    expect(t.svc.getStatus(1).deleted).toBe(true);
    expect(t.removed).toHaveBeenCalledWith(1);
  });

  test("offline: the error is recorded and what arrived is kept", async () => {
    const t = setup();
    t.repo.upsertActivity(ride(1, OLD));
    t.client.getActivityStreams.mockRejectedValueOnce(new StravaError("network"));
    await t.svc.ensure(1);
    expect((t.svc.getStatus(1).error as StravaError).kind).toBe("network");
    expect(t.repo.getActivityDetail(1)!.detail).not.toBeNull();
    // retry asks only for the streams
    await t.svc.ensure(1);
    expect(t.client.getActivity).toHaveBeenCalledTimes(1);
    expect(t.client.getActivityStreams).toHaveBeenCalledTimes(2);
    expect(t.svc.getStatus(1).error).toBeUndefined();
  });

  test("opening a ride being prefetched shares the request", async () => {
    const t = setup();
    t.repo.upsertActivity(ride(42, OLD));
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    t.client.getActivity.mockImplementationOnce(async (id: number) => {
      await gate;
      return detail({ id });
    });
    const pre = t.svc.prefetch();
    const open = t.svc.ensure(42);
    release();
    await Promise.all([pre, open]);
    expect(t.client.getActivity).toHaveBeenCalledTimes(1);
    expect(t.client.getActivityStreams).toHaveBeenCalledTimes(1);
    expect(t.client.getActivity.mock.calls[0]![1]).toEqual({ priority: "background" });
    expect(t.repo.getActivityDetail(42)!.detail).not.toBeNull();
  });

  test("prefetch fetches only the recent rides lacking detail, newest first, in the background", async () => {
    const t = setup();
    for (let i = 1; i <= 25; i++) t.repo.upsertActivity(ride(i, new Date(Date.parse(OLD) - i * 3600_000).toISOString()));
    for (const id of [1, 2, 3, 5, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18]) {
      t.repo.saveActivityDetail(id, detail({ id }));
      t.repo.saveStreams(id, {});
    }
    await t.svc.prefetch();
    expect(t.client.getActivity.mock.calls.map((c) => c[0])).toEqual([4, 6, 7, 19, 20]);
    expect(t.client.getActivity.mock.calls.every((c) => (c[1] as { priority: string }).priority === "background")).toBe(true);
    // background failures are not shown
    expect(t.svc.getStatus(4).error).toBeUndefined();
  });

  test("prefetch stops at the budget and resumes on the next call", async () => {
    const t = setup();
    for (let i = 1; i <= 5; i++) t.repo.upsertActivity(ride(i, new Date(Date.parse(OLD) - i * 3600_000).toISOString()));
    t.client.getActivity.mockImplementation(async (id: number) => {
      if (id === 3) throw new StravaError("budget_exhausted");
      return detail({ id });
    });
    await t.svc.prefetch();
    expect(t.client.getActivity.mock.calls.map((c) => c[0])).toEqual([1, 2, 3]);
    expect(t.svc.getStatus(3).error).toBeUndefined();
    t.client.getActivity.mockImplementation(async (id: number) => detail({ id }));
    await t.svc.prefetch();
    expect(t.repo.recentRidesLackingDetail(20)).toEqual([]);
  });
});

describe("stream backfill", () => {
  function fakeTimers() {
    const pending: { fn: () => void; ms: number }[] = [];
    return {
      pending,
      timers: { set: (fn: () => void, ms: number) => pending.push({ fn, ms }), clear: () => undefined },
      fire: () => pending.splice(0).forEach((p) => p.fn()),
    };
  }

  function backfillSetup(n: number) {
    const ft = fakeTimers();
    const clock = () => NOW;
    const repo = new Repo(openDatabase(path.join(tmpDir(), "strava.db")), clock);
    for (let i = 1; i <= n; i++) repo.upsertActivity(ride(i, new Date(Date.parse(OLD) - i * 3600_000).toISOString()));
    const client = {
      getActivity: vi.fn(async (id: number, _o?: unknown): Promise<DetailedActivity> => detail({ id })),
      getActivityStreams: vi.fn(async (_id: number, _k?: unknown, _o?: unknown): Promise<StreamSet> => streams(60)),
    };
    const svc = new DetailService({ repo, client, clock, timers: ft.timers });
    return { repo, client, svc, ...ft };
  }
  const streamIds = (c: { getActivityStreams: { mock: { calls: unknown[][] } } }) => c.getActivityStreams.mock.calls.map((x) => x[0]);

  test("streams-only load sends no detail request", async () => {
    const t = setup();
    t.repo.upsertActivity(ride(1, OLD));
    await t.svc.load(1, { priority: "background", streamsOnly: true });
    expect(t.client.getActivity).not.toHaveBeenCalled();
    expect(t.client.getActivityStreams).toHaveBeenCalledTimes(1);
    expect(t.repo.getActivityDetail(1)).toMatchObject({ detail: null, streamsFetchedAt: expect.any(String) });
  });

  test("an interactive open during a streams-only load shares it, then fetches the detail", async () => {
    const t = setup();
    t.repo.upsertActivity(ride(1, OLD));
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    t.client.getActivityStreams.mockImplementationOnce(async () => {
      await gate;
      return streams(60);
    });
    const bg = t.svc.load(1, { priority: "background", streamsOnly: true });
    const open = t.svc.ensure(1);
    release();
    await Promise.all([bg, open]);
    expect(t.client.getActivityStreams).toHaveBeenCalledTimes(1);
    expect(t.client.getActivity).toHaveBeenCalledTimes(1);
    expect(t.client.getActivity.mock.calls[0]![1]).toEqual({ priority: "interactive" });
  });

  test("fetches every ride lacking streams, newest first, in the background, without detail", async () => {
    const t = backfillSetup(120);
    t.repo.saveStreams(3, {});
    await t.svc.backfill();
    const ids = streamIds(t.client);
    expect(ids).toHaveLength(119);
    expect(ids.slice(0, 4)).toEqual([1, 2, 4, 5]);
    expect(t.client.getActivityStreams.mock.calls.every((c) => (c[2] as { priority: string }).priority === "background")).toBe(true);
    // the detail phase only starts once every stream is fetched
    const lastStream = Math.max(...t.client.getActivityStreams.mock.invocationCallOrder);
    expect(t.client.getActivity.mock.invocationCallOrder.every((n) => n > lastStream)).toBe(true);
    expect(t.repo.ridesLackingStreams(500)).toEqual([]);
  });

  test("pauses at the daily limit and resumes after the reset, from the newest still lacking", async () => {
    const t = backfillSetup(5);
    const resetAt = new Date(NOW.getTime() + 3 * 3600_000);
    t.client.getActivityStreams.mockImplementation(async (id: number) => {
      if (id === 3) throw new StravaError("budget_exhausted", { resetAt });
      return streams(60);
    });
    await t.svc.backfill();
    expect(streamIds(t.client)).toEqual([1, 2, 3]);
    expect(t.pending.map((p) => p.ms)).toEqual([3 * 3600_000 + 5_000]);
    t.client.getActivityStreams.mockImplementation(async () => streams(60));
    t.fire();
    await vi.waitFor(() => expect(t.repo.ridesLackingStreams(10)).toEqual([]));
    expect(streamIds(t.client)).toEqual([1, 2, 3, 3, 4, 5]);
  });

  test("a manual activity's 404 is recorded as no streams and not requested again", async () => {
    const t = backfillSetup(2);
    t.client.getActivityStreams.mockImplementation(async (id: number) => {
      if (id === 1) throw new StravaError("not_found");
      return streams(60);
    });
    await t.svc.backfill();
    expect(t.repo.getActivityDetail(1)).toMatchObject({ streamsFetchedAt: expect.any(String), streamTypes: [] });
    await t.svc.backfill();
    expect(streamIds(t.client)).toEqual([1, 2]);
  });

  test("a ride failing for its own reasons is skipped for the session", async () => {
    const t = backfillSetup(3);
    t.client.getActivityStreams.mockImplementation(async (id: number) => {
      if (id === 2) throw new StravaError("server_error");
      return streams(60);
    });
    await t.svc.backfill();
    expect(streamIds(t.client)).toEqual([1, 2, 3]);
    expect(t.svc.getStatus(2).error).toBeUndefined();
    await t.svc.backfill();
    expect(streamIds(t.client)).toEqual([1, 2, 3]);
    expect(t.repo.ridesLackingStreams(10)).toEqual([2]);
  });

  test("offline stops it until called again, without a timer", async () => {
    const t = backfillSetup(3);
    t.client.getActivityStreams.mockRejectedValueOnce(new StravaError("network"));
    await t.svc.backfill();
    expect(streamIds(t.client)).toEqual([1]);
    expect(t.pending).toEqual([]);
    await t.svc.backfill();
    expect(t.repo.ridesLackingStreams(10)).toEqual([]);
  });

  test("one run at a time", async () => {
    const t = backfillSetup(3);
    const a = t.svc.backfill();
    const b = t.svc.backfill();
    expect(b).toBe(a);
    await a;
    expect(streamIds(t.client)).toEqual([1, 2, 3]);
  });

  test("stop clears a pending resume", async () => {
    const t = backfillSetup(2);
    t.client.getActivityStreams.mockRejectedValue(new StravaError("rate_limited", { resetAt: new Date(NOW.getTime() + 60_000) }));
    const cleared = vi.fn();
    (t.svc as unknown as { timers: { clear: () => void } }).timers.clear = cleared;
    await t.svc.backfill();
    t.svc.stop();
    expect(cleared).toHaveBeenCalled();
  });
});

describe("detail backfill", () => {
  function fakeTimers() {
    const pending: { fn: () => void; ms: number }[] = [];
    return {
      pending,
      timers: { set: (fn: () => void, ms: number) => pending.push({ fn, ms }), clear: () => undefined },
      fire: () => pending.splice(0).forEach((p) => p.fn()),
    };
  }

  /** `n` old rides, newest first by id, all with streams cached unless `withStreams` is false. */
  function detailSetup(n: number, withStreams = true) {
    const ft = fakeTimers();
    const clock = () => NOW;
    const repo = new Repo(openDatabase(path.join(tmpDir(), "strava.db")), clock);
    for (let i = 1; i <= n; i++) {
      repo.upsertActivity(ride(i, new Date(Date.parse(OLD) - i * 3600_000).toISOString()));
      if (withStreams) repo.saveStreams(i, streams(5));
    }
    const client = {
      getActivity: vi.fn(async (id: number, _o?: unknown): Promise<DetailedActivity> => detail({ id })),
      getActivityStreams: vi.fn(async (_id: number, _k?: unknown, _o?: unknown): Promise<StreamSet> => streams(60)),
    };
    const removed = vi.fn();
    const svc = new DetailService({ repo, client, clock, timers: ft.timers, onRideRemoved: removed });
    return { repo, client, svc, removed, ...ft };
  }
  const detailIds = (c: { getActivity: { mock: { calls: unknown[][] } } }) => c.getActivity.mock.calls.map((x) => x[0]);

  test("a detail-only load sends no streams request and saves the efforts", async () => {
    const t = setup();
    t.repo.upsertActivity(ride(1, OLD));
    await t.svc.load(1, { priority: "background", detailOnly: true });
    expect(t.client.getActivityStreams).not.toHaveBeenCalled();
    expect(t.repo.getActivityDetail(1)).toMatchObject({ streamsFetchedAt: null, detailFetchedAt: expect.any(String) });
    expect(t.repo.getActivityDetail(1)!.efforts).toHaveLength(2);
  });

  test("a detail-only load of a recent ride with stale detail doesn't refresh it", async () => {
    const t = setup();
    t.repo.upsertActivity(ride(1, RECENT));
    t.setNow(new Date(NOW.getTime() - 2 * 3600_000));
    t.repo.saveActivityDetail(1, detail({ id: 1 }));
    t.setNow(NOW);
    await t.svc.load(1, { priority: "background", detailOnly: true });
    expect(t.client.getActivity).not.toHaveBeenCalled();
  });

  test("fetches the detail of older rides lacking it, newest first, in the background, without streams", async () => {
    const t = detailSetup(120);
    t.repo.saveActivityDetail(3, detail({ id: 3 }));
    await t.svc.backfill();
    const ids = detailIds(t.client);
    expect(ids).toHaveLength(119);
    expect(ids.slice(0, 4)).toEqual([1, 2, 4, 5]);
    expect(t.client.getActivity.mock.calls.every((c) => (c[1] as { priority: string }).priority === "background")).toBe(true);
    expect(t.client.getActivityStreams).not.toHaveBeenCalled();
    expect(t.repo.ridesLackingDetail(500)).toEqual([]);
  });

  test("no detail is fetched until every ride has its streams", async () => {
    const t = detailSetup(4, false);
    let streamsLeftAtFirstDetail: number | undefined;
    t.client.getActivity.mockImplementation(async (id: number) => {
      streamsLeftAtFirstDetail ??= t.repo.ridesLackingStreams(10).length;
      return detail({ id });
    });
    await t.svc.backfill();
    expect(streamsLeftAtFirstDetail).toBe(0);
    expect(detailIds(t.client)).toEqual([1, 2, 3, 4]);
  });

  test("pauses at the budget and resumes from the newest ride still lacking detail", async () => {
    const t = detailSetup(5);
    const resetAt = new Date(NOW.getTime() + 3 * 3600_000);
    t.client.getActivity.mockImplementation(async (id: number) => {
      if (id === 3) throw new StravaError("budget_exhausted", { resetAt });
      return detail({ id });
    });
    await t.svc.backfill();
    expect(detailIds(t.client)).toEqual([1, 2, 3]);
    expect(t.pending.map((p) => p.ms)).toEqual([3 * 3600_000 + 5_000]);
    t.client.getActivity.mockImplementation(async (id: number) => detail({ id }));
    t.fire();
    await vi.waitFor(() => expect(t.repo.ridesLackingDetail(10)).toEqual([]));
    expect(detailIds(t.client)).toEqual([1, 2, 3, 3, 4, 5]);
  });

  test("a 404 removes the ride and the backfill carries on", async () => {
    const t = detailSetup(3);
    t.client.getActivity.mockImplementation(async (id: number) => {
      if (id === 2) throw new StravaError("not_found");
      return detail({ id });
    });
    await t.svc.backfill();
    expect(detailIds(t.client)).toEqual([1, 2, 3]);
    expect(t.repo.getActivity(2)).toBeUndefined();
    expect(t.removed).toHaveBeenCalledWith(2);
    expect(t.repo.ridesLackingDetail(10)).toEqual([]);
  });

  test("offline stops it until called again, without a timer", async () => {
    const t = detailSetup(3);
    t.client.getActivity.mockRejectedValueOnce(new StravaError("network"));
    await t.svc.backfill();
    expect(detailIds(t.client)).toEqual([1]);
    expect(t.pending).toEqual([]);
    await t.svc.backfill();
    expect(t.repo.ridesLackingDetail(10)).toEqual([]);
  });

  test("a ride failing for its own reasons is skipped for the session", async () => {
    const t = detailSetup(3);
    t.client.getActivity.mockImplementation(async (id: number) => {
      if (id === 2) throw new StravaError("server_error");
      return detail({ id });
    });
    await t.svc.backfill();
    await t.svc.backfill();
    expect(detailIds(t.client)).toEqual([1, 2, 3]);
    expect(t.repo.ridesLackingDetail(10)).toEqual([2]);
  });
});

describe("SyncScheduler onSyncSuccess", () => {
  test("called after a completed sync, not after a pause or failure", async () => {
    const onSyncSuccess = vi.fn();
    const results = [
      { kind: "done" as const, outcome: { added: 0, updated: 0, removed: 0, finishedAt: "" } },
      { kind: "paused" as const, until: new Date(NOW.getTime() + 60_000) },
    ];
    let n = 0;
    const engine = {
      run: async () => {
        const r = results[n++];
        if (!r) throw new Error("boom");
        return r;
      },
    };
    const timers = { set: () => 0, clear: () => undefined };
    const s = new SyncScheduler({ engine, intervalMinutes: 0, clock: () => NOW, timers, onSyncSuccess });
    s.manual();
    await s.idle();
    expect(onSyncSuccess).toHaveBeenCalledTimes(1);
    s.manual();
    await s.idle();
    s.manual();
    await s.idle();
    expect(onSyncSuccess).toHaveBeenCalledTimes(1);
  });
});
