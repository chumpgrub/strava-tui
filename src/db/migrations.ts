import type { DatabaseSync } from "node:sqlite";
import { MigrationError } from "../errors.js";

export interface Migration {
  version: number;
  sql: string;
}

export const MIGRATIONS: readonly Migration[] = [
  {
    version: 1,
    sql: `
      CREATE TABLE athlete (
        id               INTEGER PRIMARY KEY,
        firstname        TEXT NOT NULL,
        lastname         TEXT NOT NULL,
        measurement_pref TEXT,
        ftp              INTEGER,
        raw_json         TEXT NOT NULL,
        fetched_at       TEXT NOT NULL
      );

      CREATE TABLE activities (
        id                  INTEGER PRIMARY KEY,
        sport_type          TEXT NOT NULL,
        name                TEXT NOT NULL,
        start_date_utc      TEXT NOT NULL,
        start_date_local    TEXT NOT NULL,
        distance_m          REAL NOT NULL,
        moving_time_s       INTEGER NOT NULL,
        elapsed_time_s      INTEGER NOT NULL,
        elevation_gain_m    REAL,
        avg_speed_mps       REAL,
        max_speed_mps       REAL,
        avg_hr              REAL,
        max_hr              REAL,
        avg_watts           REAL,
        weighted_avg_watts  REAL,
        trainer             INTEGER NOT NULL DEFAULT 0,
        gear_id             TEXT,
        summary_polyline    TEXT,
        raw_json            TEXT NOT NULL,
        fetched_at          TEXT NOT NULL
      );
      CREATE INDEX activities_start_date ON activities (start_date_utc DESC);

      CREATE TABLE sync_state (
        key        TEXT PRIMARY KEY,
        value      TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE api_usage (
        id            INTEGER PRIMARY KEY CHECK (id = 1),
        snapshot_json TEXT NOT NULL,
        recorded_at   TEXT NOT NULL
      );
    `,
  },
  {
    version: 2,
    sql: `
      ALTER TABLE activities ADD COLUMN pr_count INTEGER;
      ALTER TABLE activities ADD COLUMN suffer_score REAL;
      UPDATE activities SET
        pr_count     = json_extract(raw_json, '$.pr_count'),
        suffer_score = json_extract(raw_json, '$.suffer_score');

      CREATE TABLE gear (
        id         TEXT PRIMARY KEY,
        name       TEXT NOT NULL,
        retired    INTEGER NOT NULL DEFAULT 0,
        fetched_at TEXT NOT NULL
      );
    `,
  },
];

export function schemaVersion(db: DatabaseSync): number {
  const row = db.prepare("PRAGMA user_version").get() as { user_version: number };
  return row.user_version;
}

/**
 * Apply pending migrations in order, each in its own transaction (which also
 * bumps user_version, so a failed migration leaves the version unchanged).
 */
export function runMigrations(db: DatabaseSync, migrations: readonly Migration[] = MIGRATIONS): number {
  const latest = migrations.reduce((max, m) => Math.max(max, m.version), 0);
  let current = schemaVersion(db);

  if (current > latest) {
    throw new MigrationError(
      `The local database is at schema version ${current}, but this strava-tui only knows up to ` +
        `version ${latest}. It was created by a newer strava-tui; upgrade strava-tui to use it.`,
    );
  }

  const pending = [...migrations].filter((m) => m.version > current).sort((a, b) => a.version - b.version);
  for (const m of pending) {
    try {
      db.exec("BEGIN IMMEDIATE");
      db.exec(m.sql);
      db.exec(`PRAGMA user_version = ${m.version}`);
      db.exec("COMMIT");
      current = m.version;
    } catch (err) {
      if (db.isTransaction) db.exec("ROLLBACK");
      throw new MigrationError(
        `Database migration ${m.version} failed: ${(err as Error).message}`,
        { cause: err },
      );
    }
  }
  return current;
}
