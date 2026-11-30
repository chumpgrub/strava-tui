import { DatabaseSync } from "node:sqlite";
import { describe, expect, test } from "vitest";
import { MIGRATIONS, runMigrations } from "../src/db/migrations.js";
import { Repo, type SaveLoad } from "../src/db/repo.js";
import { history } from "./helpers/fakeStrava.js";

function repo(): Repo {
  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  runMigrations(db);
  return new Repo(db, () => new Date("2026-11-28T12:00:00Z"));
}

const load = (activityId: number, over: Partial<SaveLoad> = {}): SaveLoad => ({
  activityId,
  load: 80,
  method: "hr",
  lowConfidence: false,
  ftp: 250,
  lthr: 170,
  streamsFetchedAt: "2026-11-28T10:00:00.000Z",
  ...over,
});

describe("migration 5", () => {
  test("upgrade from v4 keeps rides, with no loads cached", () => {
    const db = new DatabaseSync(":memory:");
    db.exec("PRAGMA foreign_keys = ON");
    runMigrations(db, MIGRATIONS.filter((m) => m.version <= 4));
    new Repo(db).upsertActivities(history(30));
    runMigrations(db);
    const r = new Repo(db);
    const rows = r.listRideLoads();
    expect(rows).toHaveLength(30);
    expect(rows.every((x) => x.cached === null)).toBe(true);
  });
});

describe("cached ride loads", () => {
  test("saved loads come back with their inputs, oldest ride first", () => {
    const r = repo();
    r.upsertActivities(history(3));
    r.saveRideLoads([load(1), load(3, { load: null, method: "none", ftp: null, lthr: null, streamsFetchedAt: null })]);
    const rows = r.listRideLoads();
    expect(rows.map((x) => x.id)).toEqual([3, 2, 1]);
    expect(rows[2]!.cached).toEqual({
      load: 80,
      method: "hr",
      lowConfidence: false,
      ftp: 250,
      lthr: 170,
      streamsFetchedAt: "2026-11-28T10:00:00.000Z",
    });
    expect(rows[1]!.cached).toBeNull();
    expect(rows[0]!.cached).toMatchObject({ load: null, method: "none" });
  });

  test("saving again replaces the cached load", () => {
    const r = repo();
    r.upsertActivities(history(1));
    r.saveRideLoads([load(1, { load: 110, method: "estimate", lowConfidence: true })]);
    r.saveRideLoads([load(1, { load: 96 })]);
    expect(r.listRideLoads()[0]!.cached).toMatchObject({ load: 96, method: "hr", lowConfidence: false });
  });

  test("a ride's cached load is removed with the ride", () => {
    const r = repo();
    r.upsertActivities(history(2));
    r.saveRideLoads([load(1), load(2)]);
    r.deleteRide(1);
    r.upsertActivities(history(1));
    expect(r.listRideLoads().find((x) => x.id === 1)!.cached).toBeNull();
  });

  test("loads for rides no longer cached are skipped", () => {
    const r = repo();
    r.upsertActivities(history(1));
    r.saveRideLoads([load(1), load(99)]);
    expect(r.listRideLoads()).toHaveLength(1);
  });
});

describe("rides lacking streams", () => {
  test("only rides never fetched; empty sets don't count", () => {
    const r = repo();
    r.upsertActivities(history(3)); // 1 newest, 3 oldest
    r.saveStreams(1, { time: [0, 1], heartrate: [140, 141] });
    r.saveStreams(2, {});
    expect(r.ridesLackingStreams(50)).toEqual([3]);
    expect(r.streamsProgress()).toEqual({ fetched: 2, total: 3 });
  });

  test("newest first, limited", () => {
    const r = repo();
    r.upsertActivities(history(500));
    const ids = r.ridesLackingStreams(50);
    expect(ids).toHaveLength(50);
    expect(ids).toEqual(Array.from({ length: 50 }, (_, i) => i + 1));
  });
});
