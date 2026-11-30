import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, test } from "vitest";
import { MIGRATIONS, runMigrations } from "../src/db/migrations.js";
import { openDatabase } from "../src/db/open.js";
import { Repo } from "../src/db/repo.js";
import { detail, effort, lap, streams } from "./helpers/detail.js";
import { activity } from "./helpers/fixtures.js";
import { history } from "./helpers/fakeStrava.js";
import { tmpDir } from "./helpers/tmp.js";

function repo(): { db: DatabaseSync; r: Repo } {
  const db = openDatabase(path.join(tmpDir(), "strava.db"));
  return { db, r: new Repo(db, () => new Date("2026-11-28T12:00:00Z")) };
}

const count = (db: DatabaseSync, table: string, id: number) =>
  (db.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE activity_id = ?`).get(id) as { n: number }).n;

describe("cached ride detail", () => {
  test("saving detail replaces efforts and laps", () => {
    const { r } = repo();
    r.upsertActivity(activity());
    const twelve = Array.from({ length: 12 }, (_, i) => effort({ id: 2000 + i }));
    const fourteen = Array.from({ length: 14 }, (_, i) => effort({ id: 3000 + i, pr_rank: i === 0 ? 1 : null }));
    expect(r.saveActivityDetail(123, detail({ segment_efforts: twelve }))).toBe(true);
    expect(r.getActivityDetail(123)!.efforts).toHaveLength(12);
    r.saveActivityDetail(123, detail({ segment_efforts: fourteen, laps: [lap(), lap({ lap_index: 2 })] }));
    const d = r.getActivityDetail(123)!;
    expect(d.efforts).toHaveLength(14);
    expect(d.efforts.map((e) => e.id)).toEqual(fourteen.map((e) => String(e.id)));
    expect(d.efforts[0]).toMatchObject({ prRank: 1, avgGrade: 4.2, distanceM: 1500, elapsedTimeS: 300 });
    expect(d.laps.map((l) => l.lapIndex)).toEqual([1, 2]);
    expect(d.detail?.device_name).toBe("Garmin Edge 840");
    expect(d.detailFetchedAt).toBe("2026-11-28T12:00:00.000Z");
  });

  test("efforts with IDs beyond 2^53 are saved and keep their exact IDs", () => {
    const { r } = repo();
    r.upsertActivity(activity());
    const ids = ["3562244551541219328", "3562244551541219329"]; // equal once rounded to a JS number
    expect(r.saveActivityDetail(123, detail({ segment_efforts: ids.map((id, i) => effort({ id, segment: { id: 614 + i, name: "Climb", distance: 1500, average_grade: 4 } })) }))).toBe(true);
    expect(r.getActivityDetail(123)!.efforts.map((e) => e.id)).toEqual(ids);
  });

  test("detail for an uncached ride is not written", () => {
    const { r } = repo();
    expect(r.saveActivityDetail(999, detail({ id: 999 }))).toBe(false);
    expect(r.saveStreams(999, streams(5))).toBe(false);
  });

  test("streams round-trip and are read per type", () => {
    const { r } = repo();
    r.upsertActivity(activity());
    const s = streams(3600, { watts: Array.from({ length: 3600 }, (_, i) => (i % 7 === 0 ? null : 200 + (i % 50))) });
    r.saveStreams(123, s);
    expect(r.readStream(123, "heartrate")).toEqual(s.heartrate);
    expect(r.readStream(123, "watts")).toEqual(s.watts);
    expect(r.readStream(123, "latlng")).toBeUndefined();
    expect(r.getActivityDetail(123)!.streamTypes).toEqual(["altitude", "distance", "heartrate", "time", "watts"]);
  });

  test("an empty stream set is recorded as fetched", () => {
    const { r } = repo();
    r.upsertActivity(activity());
    expect(r.getActivityDetail(123)!.streamsFetchedAt).toBeNull();
    r.saveStreams(123, {});
    const d = r.getActivityDetail(123)!;
    expect(d.streamsFetchedAt).not.toBeNull();
    expect(d.streamTypes).toEqual([]);
  });

  test("summary upserts keep cached detail", () => {
    const { r } = repo();
    r.upsertActivity(activity());
    r.saveActivityDetail(123, detail());
    r.saveStreams(123, streams(10));
    r.upsertActivity(activity({ name: "Renamed" }));
    const d = r.getActivityDetail(123)!;
    expect(d.ride.name).toBe("Renamed");
    expect(d.detail).not.toBeNull();
    expect(d.efforts).toHaveLength(2);
    expect(d.streamTypes.length).toBeGreaterThan(0);
  });

  test("removing a ride removes its detail, streams, efforts and laps", () => {
    const { db, r } = repo();
    const rides = history(3);
    r.upsertActivities(rides);
    for (const a of rides) {
      r.saveActivityDetail(a.id, detail({ id: a.id, segment_efforts: Array.from({ length: 10 }, (_, i) => effort({ id: a.id * 100 + i })), laps: [lap(), lap({ lap_index: 2 }), lap({ lap_index: 3 })] }));
      r.saveStreams(a.id, streams(10));
    }
    expect(r.deleteRide(1)).toBe(true);
    for (const t of ["streams", "segment_efforts", "laps"]) expect(count(db, t, 1)).toBe(0);
    expect(count(db, "segment_efforts", 2)).toBe(10);
    expect(r.deleteRidesInWindow(null, [3])).toBe(1);
    for (const t of ["streams", "segment_efforts", "laps"]) expect(count(db, t, 2)).toBe(0);
    expect(count(db, "laps", 3)).toBe(3);
  });

  test("rides lacking detail among the most recent", () => {
    const { r } = repo();
    // ids 1 (newest) .. 4
    r.upsertActivities(history(4));
    r.saveActivityDetail(1, detail({ id: 1 }));
    r.saveStreams(1, streams(5));
    r.saveActivityDetail(2, detail({ id: 2 }));
    expect(r.recentRidesLackingDetail(3)).toEqual([2, 3]);
    r.saveStreams(2, {});
    expect(r.recentRidesLackingDetail(2)).toEqual([]);
    expect(r.recentRidesLackingDetail(20)).toEqual([3, 4]);
  });

  test("zones are replaced and read back", () => {
    const { r } = repo();
    expect(r.getZones()).toBeUndefined();
    r.saveZones({ heart_rate: { zones: [{ min: 0, max: 120 }, { min: 120, max: -1 }] } });
    r.saveZones({ heart_rate: { zones: [{ min: 0, max: 130 }, { min: 130, max: -1 }] } });
    expect(r.getZones()?.zones.heart_rate?.zones[0]?.max).toBe(130);
  });
});

describe("efforts on a segment", () => {
  const seg = (id: number) => ({ id, name: "Col de Test", distance: 2100, average_grade: 6.1 });
  const ride = (id: number, date: string, over: Partial<ReturnType<typeof activity>> = {}) =>
    activity({ id, name: `Ride ${id}`, start_date: `${date}T07:00:00Z`, start_date_local: `${date}T07:00:00Z`, ...over });

  function seeded() {
    const t = repo();
    t.r.upsertActivity(ride(1, "2026-11-20"));
    t.r.upsertActivity(ride(2, "2026-09-01", { sport_type: "VirtualRide", trainer: true }));
    t.r.upsertActivity(ride(3, "2026-06-03"));
    t.r.saveActivityDetail(1, detail({ id: 1, segment_efforts: [effort({ id: 11, segment: seg(77), start_date_local: "2026-11-20T07:30:00Z" })] }));
    t.r.saveActivityDetail(
      2,
      detail({
        id: 2,
        segment_efforts: [
          effort({ id: 21, segment: seg(77), start_date_local: "2026-09-01T07:20:00Z" }),
          effort({ id: 22, segment: seg(78), start_date_local: "2026-09-01T07:40:00Z" }),
          effort({ id: 23, segment: seg(77), start_date_local: "2026-09-01T08:10:00Z" }),
        ],
      }),
    );
    t.r.saveActivityDetail(3, detail({ id: 3, segment_efforts: [effort({ id: 31, segment: seg(77), start_date_local: "2026-06-03T07:15:00Z" })] }));
    return t;
  }

  test("across rides, newest first, with the ride's name and type", () => {
    const { r } = seeded();
    const efforts = r.segmentEfforts(77);
    expect(efforts.map((e) => e.id)).toEqual(["11", "23", "21", "31"]);
    expect(efforts[1]).toMatchObject({ activityId: 2, rideName: "Ride 2", sportType: "VirtualRide", trainer: true, segmentId: 77 });
    expect(efforts[0]).toMatchObject({ activityId: 1, rideName: "Ride 1", sportType: "Ride", trainer: false });
  });

  test("other segments are left out", () => {
    const { r } = seeded();
    expect(r.segmentEfforts(77).map((e) => e.id)).not.toContain("22");
    expect(r.segmentEfforts(78).map((e) => e.id)).toEqual(["22"]);
  });

  test("a removed ride's efforts are gone", () => {
    const { r } = seeded();
    r.deleteRide(2);
    expect(r.segmentEfforts(77).map((e) => e.id)).toEqual(["11", "31"]);
  });

  test("rides without detail, newest first, and the detail coverage", () => {
    const { r } = repo();
    r.upsertActivity(ride(1, "2026-11-20"));
    r.upsertActivity(ride(2, "2026-09-01"));
    r.upsertActivity(ride(3, "2026-06-03"));
    r.saveActivityDetail(1, detail({ id: 1 }));
    r.saveStreams(2, streams(5));
    expect(r.ridesLackingDetail(10)).toEqual([2, 3]);
    expect(r.detailProgress()).toEqual({ fetched: 1, total: 3 });
  });

  test("rides without detail are limited to the newest", () => {
    const { r } = repo();
    const start = Date.parse("2026-11-20T07:00:00Z");
    r.upsertActivities(
      Array.from({ length: 500 }, (_, i) => {
        const d = new Date(start - i * 86_400_000).toISOString();
        return activity({ id: i + 1, start_date: d, start_date_local: d });
      }),
    );
    expect(r.ridesLackingDetail(50)).toEqual(Array.from({ length: 50 }, (_, i) => i + 1));
  });
});

describe("migration 3", () => {
  test("upgrade from v2 keeps rides, with no detail cached", () => {
    const db = new DatabaseSync(":memory:");
    db.exec("PRAGMA foreign_keys = ON");
    runMigrations(db, MIGRATIONS.slice(0, 2));
    const old = new Repo(db);
    old.upsertActivities(history(800));
    runMigrations(db);
    const r = new Repo(db);
    expect(r.listFeedRides()).toHaveLength(800);
    expect(r.getActivityDetail(1)).toMatchObject({ detail: null, detailFetchedAt: null, streamsFetchedAt: null, efforts: [], laps: [] });
    expect(r.recentRidesLackingDetail(20)).toHaveLength(20);
  });
});
