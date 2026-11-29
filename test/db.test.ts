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
    expect(r.upsertActivity(activity({ name: "First" }))).toBe("saved");
    expect(r.upsertActivity(activity({ name: "Second" }))).toBe("saved");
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
    expect(r.upsertActivity(activity({ id: 7, sport_type: "VirtualRide", trainer: true, average_watts: 210 }))).toBe("saved");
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
});
