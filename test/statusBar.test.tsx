import { render } from "ink-testing-library";
import { describe, expect, test } from "vitest";
import { StatusBar } from "../src/components/StatusBar.js";
import type { SyncState } from "../src/sync/engine.js";

const NOW = new Date("2026-11-28T12:00:00Z");
const base: SyncState = { status: "idle", pages: 0, stored: 0, dataVersion: 0 };
const frame = (sync: SyncState, offline = false) => render(<StatusBar offline={offline} sync={sync} now={NOW} />).lastFrame()!;
const hhmm = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

describe("StatusBar sync states", () => {
  test("idle: relative last sync, or never synced", () => {
    expect(frame({ ...base, lastSuccessAt: "2026-11-28T11:56:00Z" })).toContain("synced 4m ago");
    expect(frame(base)).toContain("never synced");
  });

  test("syncing shows phase and rides stored", () => {
    expect(frame({ ...base, status: "syncing", phase: "backfill", stored: 400 })).toContain("syncing backfill · 400 rides");
  });

  test("paused shows when it resumes", () => {
    const until = "2026-11-28T12:15:00.000Z";
    expect(frame({ ...base, status: "paused", until })).toContain(`sync paused until ${hhmm(until)}`);
  });

  test("errors: rate limited, offline, generic", () => {
    const resetAt = "2026-11-28T12:15:00.000Z";
    expect(frame({ ...base, status: "error", error: { kind: "rate_limited", message: "", resetAt } })).toContain(
      `rate limited until ${hhmm(resetAt)}`,
    );
    const offline = frame({ ...base, status: "error", error: { kind: "network", message: "" } });
    expect(offline).toContain("offline");
    expect(offline).not.toContain("sync failed");
    expect(frame({ ...base, status: "error", error: { kind: "server_error", message: "" } })).toContain("sync failed");
  });
});
