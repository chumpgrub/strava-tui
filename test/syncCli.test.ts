import { describe, expect, test, vi } from "vitest";
import { main } from "../src/main.js";
import { KEY_BACKFILL_BEFORE } from "../src/sync/engine.js";
import { json } from "./helpers/fakeFetch.js";
import { fakeStrava, history } from "./helpers/fakeStrava.js";
import { NOW, signedInTokens, testServices, tmpHome } from "./helpers/services.js";

async function run(argv: string[], home: string, fetch: typeof globalThis.fetch) {
  let stdout = "";
  let stderr = "";
  const code = await main(
    argv,
    { stdout: (s) => (stdout += s), stderr: (s) => (stderr += s), isTTY: false },
    { env: {}, home, fetch, clock: () => NOW, sleep: async () => undefined },
  );
  return { code, stdout, stderr };
}

const ANSI = /\u001b\[/;

describe("strava-tui sync", () => {
  test("success prints page lines and a summary, exit 0", async () => {
    const home = tmpHome({ tokens: signedInTokens() });
    const fs = fakeStrava(history(1203));
    const r = await run(["sync"], home, fs.fetch);
    expect(r.code).toBe(0);
    expect(r.stdout).toMatch(/^backfill · page 1 · 200 rides stored$/m);
    expect(r.stdout).toMatch(/^incremental · page 1 · /m);
    expect(r.stdout.trim().split("\n").at(-1)).toBe("1,203 new, 0 updated, 0 removed · 1,203 rides cached");
    expect(r.stdout + r.stderr).not.toMatch(ANSI);

    fs.state.activities.push(...history(3, { newest: "2026-11-28T08:00:00Z", stepHours: 1, firstId: 5000 }));
    const again = await run(["sync"], home, fs.fetch);
    expect(again.stdout).toMatch(/^3 new, \d+ updated, 0 removed · 1,206 rides cached$/m);
  });

  test("not signed in: exit 1, no HTTP requests", async () => {
    const fs = fakeStrava(history(3));
    const r = await run(["sync"], tmpHome(), fs.fetch);
    expect(r.code).toBe(1);
    expect(r.stderr).toContain("strava-tui auth");
    expect(fs.fetch).not.toHaveBeenCalled();
  });

  test("429: exit 1 with the reset time, backfill position kept", async () => {
    const home = tmpHome({ tokens: signedInTokens() });
    const fs = fakeStrava(history(500), { fail: (_c, n) => (n === 2 ? json({}, 429) : undefined) });
    const r = await run(["sync"], home, fs.fetch);
    expect(r.code).toBe(1);
    expect(r.stderr).toContain(new Date("2026-11-28T12:15:00Z").toLocaleTimeString());
    const s = testServices(home);
    expect(s.repo.getSyncState(KEY_BACKFILL_BEFORE)).toBeDefined();
    expect(s.repo.countActivities()).toBe(200);
    s.close();
  });

  test("--full removes a ride deleted on Strava", async () => {
    const home = tmpHome({ tokens: signedInTokens() });
    const fs = fakeStrava(history(40, { stepHours: 24 * 60 }));
    await run(["sync"], home, fs.fetch);
    fs.state.activities = fs.state.activities.filter((a) => a.id !== 30);
    const r = await run(["sync", "--full"], home, fs.fetch);
    expect(r.code).toBe(0);
    expect(r.stdout).toMatch(/^full · page 1 · /m);
    expect(r.stdout).toContain("1 removed · 39 rides cached");
  });

  test("sync command fetches no detail or streams", async () => {
    const home = tmpHome({ tokens: signedInTokens() });
    const fs = fakeStrava(history(30));
    const r = await run(["sync"], home, fs.fetch);
    expect(r.code).toBe(0);
    // give any stray background work a chance to show up
    await new Promise((res) => setTimeout(res, 50));
    expect(fs.state.detailCalls).toEqual([]);
  });

  test("a TUI sync prefetches the recent rides, then backfills streams, then detail, for the rest", async () => {
    const home = tmpHome({ tokens: signedInTokens() });
    const fs = fakeStrava(history(30));
    const s = testServices(home, { fetch: fs.fetch });
    s.scheduler.manual();
    await s.scheduler.idle();
    await vi.waitFor(() => expect(s.repo.ridesLackingStreams(100)).toEqual([]));
    await vi.waitFor(() => expect(s.repo.ridesLackingDetail(100)).toEqual([]));
    await vi.waitFor(() => expect(s.detail.isBackfilling()).toBe(false));
    const details = fs.state.detailCalls.filter((p) => !p.endsWith("/streams"));
    const streamCalls = fs.state.detailCalls.filter((p) => p.endsWith("/streams"));
    expect(details).toHaveLength(30);
    expect(streamCalls).toHaveLength(30);
    // the backfill's ten, newest first: streams, then detail
    expect(streamCalls.slice(20)).toEqual(Array.from({ length: 10 }, (_, i) => `/api/v3/activities/${21 + i}/streams`));
    expect(details.slice(20)).toEqual(Array.from({ length: 10 }, (_, i) => `/api/v3/activities/${21 + i}`));
    const order = fs.state.detailCalls;
    expect(order.indexOf("/api/v3/activities/21")).toBeGreaterThan(order.indexOf("/api/v3/activities/30/streams"));
    s.close();
  });

  test("unknown flag on sync, or --full elsewhere, exits 2; help lists sync", async () => {
    const home = tmpHome();
    const fs = fakeStrava([]);
    expect((await run(["sync", "--everything"], home, fs.fetch)).code).toBe(2);
    expect((await run(["auth", "--full"], home, fs.fetch)).code).toBe(2);
    const help = await run(["--help"], home, fs.fetch);
    expect(help.stdout).toContain("sync --full");
  });
});
