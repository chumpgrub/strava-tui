import { describe, expect, test } from "vitest";
import { isStravaError } from "../src/api/errors.js";
import { KEY_BACKFILL_BEFORE, KEY_BACKFILL_COMPLETE, KEY_LAST_SUCCESS, SyncEngine } from "../src/sync/engine.js";
import { json } from "./helpers/fakeFetch.js";
import { activity } from "./helpers/fixtures.js";
import { fakeStrava, history, type FakeStravaOptions } from "./helpers/fakeStrava.js";
import { signedInTokens, testServices, tmpHome } from "./helpers/services.js";
import type { SummaryActivity } from "../src/api/types.js";

const epoch = (iso: string) => Math.floor(Date.parse(iso) / 1000);

function setup(acts: SummaryActivity[], opts: FakeStravaOptions = {}) {
  const fs = fakeStrava(acts, opts);
  const s = testServices(tmpHome({ tokens: signedInTokens() }), { fetch: fs.fetch });
  const engine = new SyncEngine({ repo: s.repo, client: s.client, clock: s.clock });
  return { fs, s, engine };
}

const interactive = { priority: "interactive" } as const;
const networkError = () => {
  throw new TypeError("fetch failed");
};

describe("backfill", () => {
  test("450 activities (300 rides) take three pages and complete the backfill", async () => {
    const acts = history(450, { stepHours: 12, sport: (i) => (i % 3 === 2 ? "Run" : "Ride") });
    const { fs, s, engine } = setup(acts);
    const r = await engine.run(interactive);
    // three backfill pages (no `after`), then one incremental page
    expect(fs.state.calls.filter((c) => c.after === undefined)).toHaveLength(3);
    expect(fs.state.calls).toHaveLength(4);
    expect(s.repo.countActivities()).toBe(300);
    expect(s.repo.getSyncState(KEY_BACKFILL_COMPLETE)).toBe("1");
    expect(r).toMatchObject({ kind: "done", outcome: { added: 300, updated: 0, removed: 0 } });
  });

  test("the cursor comes from the oldest activity of any sport", async () => {
    const acts = history(201, { sport: (i) => (i === 199 ? "Run" : "Ride") });
    const { fs, engine } = setup(acts);
    await engine.run(interactive);
    const run = acts[199]!;
    expect(fs.state.calls[1]?.before).toBe(epoch(run.start_date) + 1);
  });

  test("an interrupted backfill resumes from the saved cursor", async () => {
    const acts = history(1000, { stepHours: 6 });
    let failing = true;
    const { fs, s, engine } = setup(acts, {
      fail: (_c, n) => (failing && n >= 3 ? networkError() : undefined),
    });
    await expect(engine.run(interactive)).rejects.toSatisfy((e) => isStravaError(e, "network"));
    const cursor = Number(s.repo.getSyncState(KEY_BACKFILL_BEFORE));
    expect(s.repo.countActivities()).toBe(399);
    expect(s.repo.getSyncState(KEY_BACKFILL_COMPLETE)).toBeUndefined();

    failing = false;
    fs.state.calls.length = 0;
    await engine.run(interactive);
    expect(fs.state.calls[0]?.before).toBe(cursor);
    expect(s.repo.countActivities()).toBe(1000);
  });
});

describe("incremental", () => {
  async function synced(acts: SummaryActivity[], opts: FakeStravaOptions = {}) {
    const x = setup(acts, opts);
    await x.engine.run(interactive);
    x.fs.state.calls.length = 0;
    return x;
  }

  test("a new ride is fetched with a 7-day overlap", async () => {
    const { fs, s, engine } = await synced(history(5, { newest: "2026-11-20T08:00:00Z" }));
    fs.state.activities.push(activity({ id: 99, start_date: "2026-11-27T08:00:00Z" }));
    const r = await engine.run(interactive);
    expect(fs.state.calls).toEqual([{ after: epoch("2026-11-13T08:00:00Z"), before: undefined, page: 1, perPage: 200 }]);
    expect(s.repo.getActivity(99)).toBeDefined();
    expect(r).toMatchObject({ kind: "done", outcome: { added: 1, removed: 0 } });
  });

  test("a late upload inside the overlap is caught", async () => {
    const { fs, s, engine } = await synced([activity({ id: 2, start_date: "2026-11-26T08:00:00Z" })]);
    fs.state.activities.push(activity({ id: 1, start_date: "2026-11-25T08:00:00Z" }));
    await engine.run(interactive);
    expect(s.repo.getActivity(1)).toBeDefined();
  });

  test("a rename is picked up", async () => {
    const { fs, s, engine } = await synced(history(3));
    fs.state.activities[1] = { ...fs.state.activities[1]!, name: "Renamed" };
    const r = await engine.run(interactive);
    expect(s.repo.getActivity(2)?.name).toBe("Renamed");
    expect(r).toMatchObject({ outcome: { updated: 3 } });
  });

  test("deleted rides and sport changes inside the window are removed", async () => {
    const { fs, s, engine } = await synced(history(4));
    fs.state.activities = fs.state.activities.filter((a) => a.id !== 2);
    fs.state.activities[0] = { ...fs.state.activities[0]!, sport_type: "Walk" };
    const r = await engine.run(interactive);
    expect(s.repo.getActivity(1)).toBeUndefined();
    expect(s.repo.getActivity(2)).toBeUndefined();
    expect(s.repo.getActivity(3)).toBeDefined();
    expect(r).toMatchObject({ outcome: { removed: 2 } });
  });

  test("a failed page removes nothing", async () => {
    // 250 rides over 2 days: the incremental window spans two pages
    const { fs, s, engine } = await synced(history(250, { stepHours: 0.1 }));
    fs.state.activities = fs.state.activities.filter((a) => a.id !== 5);
    fs.state.fail = (c) => (c.page === 2 ? networkError() : undefined);
    await expect(engine.run(interactive)).rejects.toThrow();
    expect(s.repo.getActivity(5)).toBeDefined();
    expect(s.repo.countActivities()).toBe(250);
  });
});

describe("full sync", () => {
  test("removes an old ride deleted on Strava", async () => {
    const acts = history(30, { stepHours: 24 * 90 });
    const { fs, s, engine } = setup(acts);
    await engine.run(interactive);
    fs.state.activities = fs.state.activities.filter((a) => a.id !== 25);
    const r = await engine.run({ full: true, priority: "interactive" });
    expect(s.repo.getActivity(25)).toBeUndefined();
    expect(s.repo.countActivities()).toBe(29);
    expect(r).toMatchObject({ outcome: { removed: 1 } });
  });

  test("an empty response never wipes the cache", async () => {
    const { fs, s, engine } = setup(history(8));
    await engine.run(interactive);
    fs.state.activities = [];
    await engine.run({ full: true, priority: "interactive" });
    expect(s.repo.countActivities()).toBe(8);
  });
});

describe("budget, errors and outcome", () => {
  test("a background backfill pauses at 80/100 and keeps its progress", async () => {
    const { fs, s, engine } = setup(history(500, { stepHours: 6 }));
    fs.state.fail = (_c, n) => {
      if (n === 2) fs.state.usage = [80, 300];
      return undefined;
    };
    const r = await engine.run({ priority: "interactive", backfillPriority: "background" });
    // clock is fixed at 12:00:00Z → next quarter hour is 12:15
    expect(r).toEqual({ kind: "paused", until: new Date("2026-11-28T12:15:00Z") });
    expect(engine.getState()).toMatchObject({ status: "paused", until: "2026-11-28T12:15:00.000Z" });
    expect(fs.state.calls).toHaveLength(2);
    expect(s.repo.countActivities()).toBe(399);
    expect(s.repo.getSyncState(KEY_LAST_SUCCESS)).toBeUndefined();
  });

  test("interactive requests still go out near the limit", async () => {
    // the first (backfill) response records 85/100; the incremental request is interactive
    const { fs, s, engine } = setup(history(3), { usage: [85, 300] });
    const r = await engine.run({ priority: "interactive", backfillPriority: "background" });
    expect(r.kind).toBe("done");
    expect(fs.state.calls).toHaveLength(2);
    expect(s.limiter.current()?.read?.short.usage).toBe(85);
  });

  test("a 429 stops the sync with the reset time", async () => {
    const { engine } = setup(history(3), { fail: () => json({ message: "Rate Limit Exceeded" }, 429) });
    const err = await engine.run(interactive).catch((e: unknown) => e);
    expect(isStravaError(err, "rate_limited")).toBe(true);
    expect(engine.getState()).toMatchObject({
      status: "error",
      error: { kind: "rate_limited", resetAt: "2026-11-28T12:15:00.000Z" },
    });
  });

  test("outcome counts and last success time; a failure keeps the last success", async () => {
    const { fs, s, engine } = setup(history(6));
    await engine.run(interactive);
    const first = s.repo.getSyncState(KEY_LAST_SUCCESS);
    expect(first).toBe("2026-11-28T12:00:00.000Z");
    fs.state.activities.push(activity({ id: 100, start_date: "2026-11-27T20:00:00Z" }), activity({ id: 101, start_date: "2026-11-27T21:00:00Z" }));
    fs.state.activities = fs.state.activities.filter((a) => a.id !== 6);
    const r = await engine.run(interactive);
    // ids 1–5 are within 7 days of the newest ride and come back as updates; 6 was the oldest
    expect(r).toMatchObject({ outcome: { added: 2, removed: 1 } });

    fs.state.fail = networkError;
    await expect(engine.run(interactive)).rejects.toSatisfy((e) => isStravaError(e, "network"));
    expect(engine.getState().error?.kind).toBe("network");
    expect(s.repo.getSyncState(KEY_LAST_SUCCESS)).toBe(first);
  });
});
