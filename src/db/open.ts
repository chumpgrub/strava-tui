import { DatabaseSync } from "node:sqlite";
import { runMigrations } from "./migrations.js";

/** Open (creating if needed) the database and bring its schema up to date. */
export function openDatabase(file: string): DatabaseSync {
  const db = new DatabaseSync(file);
  try {
    db.exec("PRAGMA journal_mode = WAL");
    db.exec("PRAGMA foreign_keys = ON");
    db.exec("PRAGMA busy_timeout = 5000");
    runMigrations(db);
    return db;
  } catch (err) {
    db.close();
    throw err;
  }
}
