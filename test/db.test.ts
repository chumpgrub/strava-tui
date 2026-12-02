import { existsSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, test } from "vitest";
import { MIGRATIONS, runMigrations, schemaVersion, type Migration } from "../src/db/migrations.js";
import { openDatabase } from "../src/db/open.js";
import { Repo } from "../src/db/repo.js";
import { MigrationError } from "../src/errors.js";
import { activity, athlete } from "./helpers/fixtures.js";
import { tmpDir } from "./helpers/tmp.js";

const latest = Math.max(...MIGRATIONS.map((m) => m.version));

function tables(db: DatabaseSync): string[] {
  return (db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name").all() as { name: string }[]).map(
    (r) => r.name,
  );
}

describe("openDatabase", () => {
  test("first run creates the file with the latest schema and WAL", () => {
    const file = path.join(tmpDir(), "strava.db");
    const db = openDatabase(file);
    expect(existsSync(file)).toBe(true);
    expect(schemaVersion(db)).toBe(latest);
    expect(tables(db)).toEqual(expect.arrayContaining(["activities", "api_usage", "athlete", "sync_state"]));
    expect((db.prepare("PRAGMA journal_mode").get() as { journal_mode: string }).journal_mode).toBe("wal");
    expect((db.prepare("PRAGMA foreign_keys").get() as { foreign_keys: number }).foreign_keys).toBe(1);
    db.close();
  });
});

describe("runMigrations", () => {
  const m: Migration[] = [
    { version: 1, sql: "CREATE TABLE a (x)" },
    { version: 2, sql: "CREATE TABLE b (x)" },
    { version: 3, sql: "CREATE TABLE c (x)" },
  ];

  test("applies pending migrations in order", () => {
    const db = new DatabaseSync(":memory:");
    runMigrations(db, m.slice(0, 1));
    expect(schemaVersion(db)).toBe(1);
    // out of order in the array: runner must still apply 2 then 3
    expect(runMigrations(db, [m[2]!, m[0]!, m[1]!])).toBe(3);
    expect(tables(db)).toEqual(["a", "b", "c"]);
  });

  test("failed migration rolls back and keeps the version", () => {
    const db = new DatabaseSync(":memory:");
    runMigrations(db, m.slice(0, 1));
    const bad: Migration = { version: 2, sql: "CREATE TABLE b (x); CREATE TABLE nope (" };
    expect(() => runMigrations(db, [m[0]!, bad])).toThrow(MigrationError);
    expect(() => runMigrations(db, [m[0]!, bad])).toThrow(/migration 2/);
    expect(schemaVersion(db)).toBe(1);
    expect(tables(db)).toEqual(["a"]);
  });

  test("refuses a database from a newer version", () => {
    const db = new DatabaseSync(":memory:");
    db.exec("PRAGMA user_version = 5");
    expect(() => runMigrations(db, m)).toThrow(/newer strava-tui/);
    expect(schemaVersion(db)).toBe(5);
  });
});

describe("Repo", () => {
  function repo(): Repo {
    const db = new DatabaseSync(":memory:");
    runMigrations(db);
    return new Repo(db, () => new Date("2026-11-28T12:00:00Z"));
  }

  test("upsert does not duplicate", () => {
    const r = repo();
    expect(r.upsertActivity(activity({ name: "First" }))).toBe("new");
    expect(r.upsertActivity(activity({ name: "Second" }))).toBe("updated");
    expect(r.countActivities()).toBe(1);
    expect(r.getActivity(123)?.name).toBe("Second");
  });

  test("raw JSON round-trips unchanged", () => {
    const r = repo();
    const a = activity({ extra: { nested: [1, 2, 3] } });
    r.upsertActivity(a);
    const cached = r.getActivity(a.id)!;
    expect(cached.raw).toEqual(a);
    expect(cached.summaryPolyline).toBe("abc~def");
    expect(cached.fetchedAt).toBe("2026-11-28T12:00:00.000Z");
  });

  test("non-ride sport types are skipped", () => {
    const r = repo();
    expect(r.upsertActivity(activity({ id: 9, sport_type: "Run" }))).toBe("skipped");
    expect(r.getActivity(9)).toBeUndefined();
    expect(r.countActivities()).toBe(0);
  });

  test("virtual ride stored with the trainer flag", () => {
    const r = repo();
    expect(r.upsertActivity(activity({ id: 7, sport_type: "VirtualRide", trainer: true, average_watts: 210 }))).toBe("new");
    const v = r.getActivity(7)!;
    expect(v.trainer).toBe(true);
    expect(v.avgWatts).toBe(210);
  });

  test("athlete, sync state and api usage", () => {
    const r = repo();
    expect(r.getAthlete()).toBeUndefined();
    r.saveAthlete(athlete());
    r.saveAthlete(athlete({ firstname: "Augusta" }));
    expect(r.getAthlete()?.firstname).toBe("Augusta");
    expect(r.getAthlete(42)?.ftp).toBe(250);
    r.setSyncState("cursor", "a");
    r.setSyncState("cursor", "b");
    expect(r.getSyncState("cursor")).toBe("b");
    expect(r.loadApiUsage()).toBeUndefined();
    r.saveApiUsage('{"x":1}');
    expect(r.loadApiUsage()).toBe('{"x":1}');
  });

  test("upsertActivities counts new, updated and skipped; stores PR count and relative effort", () => {
    const r = repo();
    r.upsertActivity(activity({ id: 1 }));
    const counts = r.upsertActivities([
      activity({ id: 1, name: "Renamed" }),
      activity({ id: 2, pr_count: 3, suffer_score: 41 }),
      activity({ id: 3, sport_type: "Run" }),
    ]);
    expect(counts).toEqual({ added: 1, updated: 1, skipped: 1 });
    expect(r.getActivity(2)?.prCount).toBe(3);
    expect(r.getActivity(2)?.sufferScore).toBe(41);
  });

  test("bikes are replaced from the athlete payload", () => {
    const r = repo();
    r.saveAthlete(athlete({ bikes: [{ id: "B1", name: "Tarmac" }, { id: "B2", name: "Old steel", retired: true }] }));
    expect(r.listGear().map((g) => g.id).sort()).toEqual(["B1", "B2"]);
    r.saveAthlete(athlete({ bikes: [{ id: "B1", name: "Tarmac SL8" }, { id: "B3", name: "Gravel" }] }));
    const gear = r.listGear();
    expect(gear.map((g) => g.id).sort()).toEqual(["B1", "B3"]);
    expect(gear.find((g) => g.id === "B1")?.name).toBe("Tarmac SL8");
    // an athlete payload without bikes leaves the cache alone
    r.saveAthlete(athlete());
    expect(r.listGear()).toHaveLength(2);
  });

  test("feed listing is newest first, latestStartUtc tracks it", () => {
    const r = repo();
    expect(r.latestStartUtc()).toBeUndefined();
    r.upsertActivity(activity({ id: 1, start_date: "2026-11-01T08:00:00Z" }));
    r.upsertActivity(activity({ id: 2, start_date: "2026-11-20T08:00:00Z" }));
    r.upsertActivity(activity({ id: 3, start_date: "2026-11-05T08:00:00Z" }));
    expect(r.listFeedRides().map((x) => x.id)).toEqual([2, 3, 1]);
    expect(r.latestStartUtc()).toBe("2026-11-20T08:00:00Z");
  });

  test("feed listing reads kJ from the raw summary", () => {
    const r = repo();
    r.upsertActivity(activity({ id: 1, kilojoules: 640.5 }));
    r.upsertActivity(activity({ id: 2, start_date: "2026-11-01T08:00:00Z" }));
    const rows = r.listFeedRides();
    expect(rows.find((x) => x.id === 1)?.kilojoules).toBe(640.5);
    expect(rows.find((x) => x.id === 2)?.kilojoules).toBeNull();
  });

  test("deleteRidesInWindow removes only unkept rides inside the window", () => {
    const r = repo();
    r.upsertActivity(activity({ id: 1, start_date: "2026-11-21T08:00:00Z" }));
    r.upsertActivity(activity({ id: 2, start_date: "2026-11-22T08:00:00Z" }));
    r.upsertActivity(activity({ id: 3, start_date: "2026-11-23T08:00:00Z" }));
    r.upsertActivity(activity({ id: 4, start_date: "2026-11-01T08:00:00Z" }));
    expect(r.deleteRidesInWindow("2026-11-20T00:00:00.000Z", [1, 3])).toBe(1);
    expect(r.listFeedRides().map((x) => x.id)).toEqual([3, 1, 4]);
    expect(r.deleteRidesInWindow(null, [3])).toBe(2);
    expect(r.listFeedRides().map((x) => x.id)).toEqual([3]);
    expect(r.deleteRide(3)).toBe(true);
    expect(r.countActivities()).toBe(0);
  });

  test("listFeedRides handles 10,000 rides in under 200 ms", () => {
    const r = repo();
    const base = Date.parse("2020-01-01T00:00:00Z");
    r.upsertActivities(
      Array.from({ length: 10_000 }, (_, i) =>
        activity({ id: i + 1, start_date: new Date(base + i * 3_600_000).toISOString().replace(/\.\d{3}Z$/, "Z") }),
      ),
    );
    const t0 = performance.now();
    const rows = r.listFeedRides();
    const ms = performance.now() - t0;
    expect(rows).toHaveLength(10_000);
    expect(ms).toBeLessThan(200);
  });
});

describe("migration 2", () => {
  test("upgrade from v1 fills PR count and relative effort from raw JSON", () => {
    const db = new DatabaseSync(":memory:");
    runMigrations(db, MIGRATIONS.slice(0, 1));
    const raw = activity({ id: 5, pr_count: 3, suffer_score: 41 });
    db.prepare(
      `INSERT INTO activities (id, sport_type, name, start_date_utc, start_date_local, distance_m, moving_time_s,
         elapsed_time_s, trainer, raw_json, fetched_at) VALUES (5, 'Ride', 'x', ?, ?, 1, 1, 1, 0, ?, ?)`,
    ).run(raw.start_date, raw.start_date_local, JSON.stringify(raw), "2026-01-01T00:00:00Z");
    runMigrations(db);
    const a = new Repo(db).getActivity(5)!;
    expect(a.prCount).toBe(3);
    expect(a.sufferScore).toBe(41);
    expect(tables(db)).toContain("gear");
  });
});
