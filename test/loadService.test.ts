import { DatabaseSync } from "node:sqlite";
import { describe, expect, test, vi } from "vitest";
import { runMigrations } from "../src/db/migrations.js";
import { Repo } from "../src/db/repo.js";
import { CHUNK, LoadService, type Thresholds } from "../src/fitness/loads.js";
import { history } from "./helpers/fakeStrava.js";
import { activity } from "./helpers/fixtures.js";

const hour = Array.from({ length: 3600 }, (_, i) => i);

function setup() {
  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  runMigrations(db);
  const repo = new Repo(db);
  let t: Thresholds = { ftp: { watts: 250, source: "strava" }, lthr: { bpm: 170, source: "config" } };
  const svc = new LoadService({ repo, thresholds: () => t });
  return { repo, svc, set: (next: Thresholds) => (t = next) };
}

/** Ride 1 outdoor with HR streams, ride 2 indoor with power, ride 3 outdoor without streams (avg HR 150, 2 h). */
function seed(repo: Repo) {
  repo.upsertActivities([
    activity({ id: 1, start_date_local: "2026-11-20T07:00:00Z", start_date: "2026-11-20T07:00:00Z", moving_time: 3600 }),
    activity({
      id: 2,
      sport_type: "VirtualRide",
      trainer: true,
      start_date_local: "2026-11-21T18:00:00Z",
      start_date: "2026-11-21T18:00:00Z",
      moving_time: 3600,
    }),
    activity({ id: 3, start_date_local: "2026-11-22T07:00:00Z", start_date: "2026-11-22T07:00:00Z", moving_time: 7200, average_heartrate: 150 }),
  ]);
  repo.saveStreams(1, { time: hour, heartrate: hour.map(() => 170) });
  repo.saveStreams(2, { time: hour, watts: hour.map(() => 200), heartrate: hour.map(() => 150) });
}

const loads = (svc: LoadService) => Object.fromEntries(svc.getSnapshot().rides.map((r) => [r.id, [r.load, r.method]]));

describe("LoadService", () => {
  test("computes and caches every ride's load", async () => {
    const t = setup();
    seed(t.repo);
    await t.svc.refresh();
    expect(loads(t.svc)).toEqual({ 1: [100, "hr"], 2: [64, "power"], 3: [110, "estimate"] });
    expect(t.svc.getSnapshot().pending).toBe(0);
    expect(t.repo.listRideLoads().every((r) => r.cached !== null)).toBe(true);
  });

  test("an unchanged cache reads no streams", async () => {
    const t = setup();
    seed(t.repo);
    await t.svc.refresh();
    const read = vi.spyOn(t.repo, "readStream");
    const fresh = new LoadService({ repo: t.repo, thresholds: () => t.svc.getSnapshot().thresholds });
    await fresh.refresh();
    expect(read).not.toHaveBeenCalled();
    expect(loads(fresh)).toEqual({ 1: [100, "hr"], 2: [64, "power"], 3: [110, "estimate"] });
  });

  test("an FTP change recomputes only the indoor rides", async () => {
    const t = setup();
    seed(t.repo);
    await t.svc.refresh();
    const read = vi.spyOn(t.repo, "readStream");
    t.set({ ftp: { watts: 200, source: "config" }, lthr: { bpm: 170, source: "config" } });
    await t.svc.refresh();
    expect(new Set(read.mock.calls.map((c) => c[0]))).toEqual(new Set([2]));
    expect(loads(t.svc)[2]).toEqual([100, "power"]);
  });

  test("an LTHR change leaves power loads alone", async () => {
    const t = setup();
    seed(t.repo);
    await t.svc.refresh();
    const read = vi.spyOn(t.repo, "readStream");
    t.set({ ftp: { watts: 250, source: "strava" }, lthr: { bpm: 150, source: "config" } });
    await t.svc.refresh();
    expect(new Set(read.mock.calls.map((c) => c[0]))).toEqual(new Set([1]));
    expect(loads(t.svc)[1]).toEqual([140, "hr"]);
  });

  test("arriving streams replace an estimate", async () => {
    const t = setup();
    seed(t.repo);
    await t.svc.refresh();
    expect(loads(t.svc)[3]).toEqual([110, "estimate"]);
    t.repo.saveStreams(3, { time: hour, heartrate: hour.map(() => 150) });
    await t.svc.refresh();
    const r3 = t.svc.getSnapshot().rides.find((r) => r.id === 3)!;
    expect(r3).toMatchObject({ load: 55, method: "hr", lowConfidence: false, streamsCached: true });
  });

  test("recomputes in chunks, newest first, notifying after each", async () => {
    const t = setup();
    t.repo.upsertActivities(history(CHUNK * 2 + 10));
    const pending: number[] = [];
    t.svc.subscribe(() => pending.push(t.svc.getSnapshot().pending));
    await t.svc.refresh();
    expect(pending).toEqual([CHUNK * 2 + 10, CHUNK + 10, 10, 0]);
    const saved = t.repo.listRideLoads().filter((r) => r.cached).length;
    expect(saved).toBe(CHUNK * 2 + 10);
  });

  test("the first chunk is the newest rides", async () => {
    const t = setup();
    t.repo.upsertActivities(history(CHUNK + 5));
    let firstChunk: number[] | null = null;
    t.svc.subscribe(() => {
      if (firstChunk === null && t.svc.getSnapshot().pending === 5) {
        firstChunk = t.repo.listRideLoads().filter((r) => r.cached).map((r) => r.id);
      }
    });
    await t.svc.refresh();
    expect(firstChunk!.sort((a, b) => a - b)).toEqual(Array.from({ length: CHUNK }, (_, i) => i + 1));
  });
});
