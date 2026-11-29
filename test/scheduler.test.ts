import { describe, expect, test } from "vitest";
import type { RunOptions, RunResult } from "../src/sync/engine.js";
import { SyncScheduler, type Timers } from "../src/sync/scheduler.js";

const NOW = new Date("2026-11-28T10:00:00Z");

function fakeTimers() {
  const pending: { fn: () => void; ms: number; id: number }[] = [];
  let nextId = 1;
  const timers: Timers = {
    set: (fn, ms) => {
      const id = nextId++;
      pending.push({ fn, ms, id });
      return id;
    },
    clear: (h) => {
      const i = pending.findIndex((p) => p.id === h);
      if (i >= 0) pending.splice(i, 1);
    },
  };
  const fire = () => {
    const t = pending.shift();
    t?.fn();
    return t;
  };
  return { timers, pending, fire };
}

/** An engine whose runs complete when the test says so. */
function fakeEngine(result: (o: RunOptions) => RunResult = () => ({ kind: "done", outcome: { added: 0, updated: 0, removed: 0, finishedAt: "" } })) {
  const runs: RunOptions[] = [];
  const releases: (() => void)[] = [];
  return {
    runs,
    releaseAll: async () => {
      while (releases.length) {
        releases.shift()!();
        await new Promise((r) => setTimeout(r, 0));
      }
    },
    run: (o: RunOptions) => {
      runs.push(o);
      return new Promise<RunResult>((resolve) => releases.push(() => resolve(result(o))));
    },
  };
}

describe("SyncScheduler", () => {
  test("three r presses during a run cause exactly one follow-up run", async () => {
    const engine = fakeEngine();
    const t = fakeTimers();
    const s = new SyncScheduler({ engine, intervalMinutes: 15, clock: () => NOW, timers: t.timers });
    s.launch();
    s.manual();
    s.manual();
    s.manual();
    await engine.releaseAll();
    await s.idle();
    expect(engine.runs).toHaveLength(2);
  });

  test("the interval fires 15 minutes after completion with background priority; launch is interactive", async () => {
    const engine = fakeEngine();
    const t = fakeTimers();
    const s = new SyncScheduler({ engine, intervalMinutes: 15, clock: () => NOW, timers: t.timers });
    s.launch();
    expect(t.pending).toHaveLength(0); // not armed until the run finishes
    await engine.releaseAll();
    await s.idle();
    expect(t.pending.map((p) => p.ms)).toEqual([15 * 60_000]);
    t.fire();
    await engine.releaseAll();
    await s.idle();
    expect(engine.runs[0]).toEqual({ full: false, priority: "interactive", backfillPriority: "background" });
    expect(engine.runs[1]).toEqual({ full: false, priority: "background", backfillPriority: "background" });
  });

  test("interval 0 arms no timer", async () => {
    const engine = fakeEngine();
    const t = fakeTimers();
    const s = new SyncScheduler({ engine, intervalMinutes: 0, clock: () => NOW, timers: t.timers });
    s.launch();
    await engine.releaseAll();
    await s.idle();
    expect(t.pending).toHaveLength(0);
  });

  test("a paused run resumes after the window resets", async () => {
    let first = true;
    const engine = fakeEngine(() => {
      if (first) {
        first = false;
        return { kind: "paused", until: new Date("2026-11-28T10:15:00Z") };
      }
      return { kind: "done", outcome: { added: 0, updated: 0, removed: 0, finishedAt: "" } };
    });
    const t = fakeTimers();
    const s = new SyncScheduler({ engine, intervalMinutes: 15, clock: () => NOW, timers: t.timers });
    s.launch();
    await engine.releaseAll();
    await s.idle();
    expect(t.pending.map((p) => p.ms)).toEqual([15 * 60_000 + 5_000]);
    t.fire();
    await engine.releaseAll();
    await s.idle();
    expect(engine.runs).toHaveLength(2);
  });

  test("a manual trigger cancels the armed interval and stop() clears timers", async () => {
    const engine = fakeEngine();
    const t = fakeTimers();
    const s = new SyncScheduler({ engine, intervalMinutes: 15, clock: () => NOW, timers: t.timers });
    s.launch();
    await engine.releaseAll();
    await s.idle();
    s.manual();
    expect(t.pending).toHaveLength(0);
    await engine.releaseAll();
    await s.idle();
    expect(t.pending).toHaveLength(1);
    s.stop();
    expect(t.pending).toHaveLength(0);
    s.manual();
    expect(engine.runs).toHaveLength(2);
  });
});
