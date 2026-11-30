import { render } from "ink-testing-library";
import stringWidth from "string-width";
import { describe, expect, test, vi } from "vitest";
import { App } from "../src/app.js";
import { KEY_BACKFILL_COMPLETE } from "../src/sync/engine.js";
import { activity, athlete } from "./helpers/fixtures.js";
import { fakeStrava, history } from "./helpers/fakeStrava.js";
import { signedInTokens, testServices, tmpHome } from "./helpers/services.js";

const KEY = { down: "\u001B[B", up: "\u001B[A", enter: "\r", esc: "\u001B", pgdn: "\u001B[6~" };
const tick = (ms = 30) => new Promise((r) => setTimeout(r, ms));

/** Fake Strava whose list responses wait until `release()`. */
function gated(acts = history(0)) {
  const fs = fakeStrava(acts, { athlete: athlete({ bikes: [{ id: "b123", name: "Tarmac" }] }) });
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  const fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input instanceof Request ? input.url : input));
    if (url.pathname.endsWith("/activities")) await gate;
    return fs.fetch(input, init);
  }) as typeof globalThis.fetch;
  return { fs, fetch, release };
}

function seeded(n: number, fetch: typeof globalThis.fetch, config?: string) {
  const s = testServices(tmpHome({ tokens: signedInTokens(), config }), { fetch });
  s.repo.saveAthlete(athlete({ bikes: [{ id: "b123", name: "Tarmac" }] }));
  s.repo.upsertActivities(history(n));
  s.repo.setSyncState(KEY_BACKFILL_COMPLETE, "1");
  return s;
}

/** The text of the selected row (marked with ›). */
const selected = (frame = "") => frame.split("\n").find((l) => l.includes("›"));

async function press(ui: ReturnType<typeof render>, ...keys: string[]) {
  for (const k of keys) {
    ui.stdin.write(k);
    // a lone ESC is held briefly while Ink waits to see if a sequence follows
    await tick(k === KEY.esc ? 120 : 15);
  }
}

describe("feed screen", () => {
  test("offline launch shows cached rides newest first", async () => {
    const offline = (() => Promise.reject(new TypeError("fetch failed"))) as typeof globalThis.fetch;
    const s = seeded(50, offline);
    const ui = render(<App services={s} />);
    expect(ui.lastFrame()).toContain("Activity 1 ");
    const f = ui.lastFrame()!;
    expect(f.indexOf("Activity 1 ")).toBeLessThan(f.indexOf("Activity 2 "));
    await vi.waitFor(() => expect(ui.lastFrame()).toContain("offline"));
    expect(ui.lastFrame()).toContain("synced"); // or "never synced"
    ui.unmount();
  });

  test("a new ride arriving keeps the selection", async () => {
    const g = gated();
    const s = seeded(10, g.fetch);
    g.fs.state.activities = [...history(10), activity({ id: 999, name: "Brand new", start_date: "2026-11-28T09:00:00Z", start_date_local: "2026-11-28T09:00:00Z" })];
    const ui = render(<App services={s} />);
    await press(ui, "j", "j");
    expect(selected(ui.lastFrame())).toContain("Activity 3");
    g.release();
    await vi.waitFor(() => expect(ui.lastFrame()).toContain("Brand new"));
    expect(selected(ui.lastFrame())).toContain("Activity 3");
    await vi.waitFor(() => expect(ui.lastFrame()).toContain("synced just now"));
    ui.unmount();
  });

  test("empty cache while the first backfill runs", async () => {
    const g = gated();
    const s = testServices(tmpHome({ tokens: signedInTokens() }), { fetch: g.fetch });
    const ui = render(<App services={s} />);
    await vi.waitFor(() => expect(ui.lastFrame()).toContain("Syncing your rides… 0 so far"));
    expect(ui.lastFrame()).toContain("syncing backfill");
    ui.unmount();
  });

  test("navigation: k at top, scrolling past the window, G and g", async () => {
    const g = gated();
    const s = seeded(100, g.fetch);
    const ui = render(<App services={s} />);
    await press(ui, "k");
    expect(selected(ui.lastFrame())).toContain("Activity 1 ");
    // 24 rows - 5 shell - sparkline - header = 17 visible
    await press(ui, ...Array(17).fill("j"));
    expect(selected(ui.lastFrame())).toContain("Activity 18");
    expect(ui.lastFrame()).not.toContain("Activity 1 ");
    await press(ui, "G");
    expect(selected(ui.lastFrame())).toContain("Activity 100");
    await press(ui, "g", KEY.pgdn);
    expect(selected(ui.lastFrame())).toContain("Activity 18");
    ui.unmount();
  });

  test("q and ? typed into search go to the input", async () => {
    const g = gated();
    const s = seeded(5, g.fetch);
    const ui = render(<App services={s} />);
    await press(ui, "/", "q", "?");
    expect(ui.lastFrame()).toContain("/ q?");
    expect(ui.lastFrame()).not.toContain("toggle this help");
    await press(ui, KEY.esc);
    expect(ui.lastFrame()).not.toContain("search:");
    ui.unmount();
  });

  test("search narrows the list; Enter keeps it, Esc in the feed clears it", async () => {
    const g = gated();
    const s = seeded(30, g.fetch);
    const ui = render(<App services={s} />);
    await press(ui, "/", "a", "2", "5", KEY.enter);
    expect(ui.lastFrame()).toContain("search: a25");
    expect(ui.lastFrame()).toContain("Activity 25");
    expect(ui.lastFrame()).not.toContain("Activity 24");
    await press(ui, KEY.esc);
    expect(ui.lastFrame()).not.toContain("search:");
    expect(ui.lastFrame()).toContain("Activity 1 ");
    expect(ui.lastFrame()).toContain("Activity 2 ");
    ui.unmount();
  });

  test("filters combine with search; the indoor summary is shown", async () => {
    const g = gated();
    const s = seeded(0, g.fetch);
    s.repo.upsertActivities([
      activity({ id: 1, name: "Zwift Gran Fondo", sport_type: "VirtualRide", start_date: "2026-11-27T08:00:00Z", start_date_local: "2026-11-27T08:00:00Z" }),
      activity({ id: 2, name: "Outdoor Gran Fondo", start_date: "2026-11-26T08:00:00Z", start_date_local: "2026-11-26T08:00:00Z" }),
      activity({ id: 3, name: "Zwift recovery", sport_type: "VirtualRide", start_date: "2026-11-25T08:00:00Z", start_date_local: "2026-11-25T08:00:00Z" }),
    ]);
    const ui = render(<App services={s} />);
    await press(ui, "f");
    expect(ui.lastFrame()).toContain("Filters");
    await press(ui, KEY.down, "\u001B[C", "\u001B[C", KEY.enter); // environment → indoor
    expect(ui.lastFrame()).toContain("filters: indoor");
    expect(ui.lastFrame()).not.toContain("Outdoor Gran Fondo");
    await press(ui, "/", "g", "r", "a", "n", KEY.enter);
    expect(ui.lastFrame()).toContain("Zwift Gran Fondo");
    expect(ui.lastFrame()).not.toContain("Zwift recovery");
    ui.unmount();
  });

  test("an invalid custom date keeps the panel open with an inline error", async () => {
    const g = gated();
    const s = seeded(3, g.fetch);
    const ui = render(<App services={s} />);
    await press(ui, "f", "\u001B[D", KEY.down); // date → custom, then the From field
    await press(ui, ..."2026-13-01".split(""), KEY.enter);
    expect(ui.lastFrame()).toContain("use YYYY-MM-DD");
    expect(ui.lastFrame()).toContain("Filters");
    await press(ui, KEY.esc);
    expect(ui.lastFrame()).not.toContain("Filters");
    ui.unmount();
  });

  test("opening a ride and returning restores selection, scroll and filters", async () => {
    const g = gated(history(60));
    const s = seeded(60, g.fetch);
    const open = vi.fn();
    s.openBrowser = open;
    const ui = render(<App services={s} />);
    await press(ui, "f", KEY.down, "\u001B[C", KEY.enter); // outdoor
    await press(ui, ...Array(39).fill("j"));
    const before = ui.lastFrame();
    expect(selected(before)).toContain("Activity 40");
    await press(ui, KEY.enter);
    expect(ui.lastFrame()).toContain("[1 Overview]");
    expect(ui.lastFrame()).toContain("Activity 40");
    expect(ui.lastFrame()).toContain("Tarmac");
    await press(ui, "o");
    expect(open).toHaveBeenCalledWith("https://www.strava.com/activities/40");
    await press(ui, KEY.esc);
    expect(ui.lastFrame()).toBe(before);
    ui.unmount();
  });

  test("help lists feed keys; r starts a sync", async () => {
    const fs = fakeStrava(history(3));
    const s = seeded(3, fs.fetch);
    const ui = render(<App services={s} />);
    await vi.waitFor(() => expect(ui.lastFrame()).toContain("synced just now"));
    const calls = fs.state.calls.length;
    await press(ui, "?");
    expect(ui.lastFrame()).toContain("search by name");
    expect(ui.lastFrame()).toContain("sync with Strava now");
    await press(ui, "?", "r");
    await vi.waitFor(() => expect(fs.state.calls.length).toBeGreaterThan(calls));
    ui.unmount();
  });

  test("status bar shows never synced while offline", async () => {
    const offline = (() => Promise.reject(new TypeError("fetch failed"))) as typeof globalThis.fetch;
    const s = testServices(tmpHome({ tokens: signedInTokens() }), { fetch: offline });
    const ui = render(<App services={s} />);
    await vi.waitFor(() => expect(ui.lastFrame()).toMatch(/offline.*never synced/));
    ui.unmount();
  });

  test("resizing the terminal re-lays out the columns", async () => {
    const g = gated();
    const s = seeded(5, g.fetch);
    const ui = render(<App services={s} />);
    const setColumns = (n: number) => {
      Object.defineProperty(ui.stdout, "columns", { value: n, configurable: true });
      ui.stdout.emit("resize");
    };
    setColumns(60);
    await tick();
    const narrow = ui.lastFrame()!;
    expect(narrow).not.toContain("Speed");
    expect(Math.max(...narrow.split("\n").map((l) => stringWidth(l)))).toBeLessThanOrEqual(60);
    setColumns(160);
    await tick();
    expect(ui.lastFrame()).toContain("Speed");
    expect(ui.lastFrame()).toContain("RE");
    ui.unmount();
  });
});

describe("feed: F", () => {
  test("opens the Fitness screen", async () => {
    const offline = (() => Promise.reject(new TypeError("fetch failed"))) as typeof globalThis.fetch;
    const ui = render(<App services={seeded(5, offline)} />);
    await tick(50);
    await press(ui, "F");
    await vi.waitFor(() => expect(ui.lastFrame()).toContain("estimates, computed locally"));
    ui.unmount();
  });

  test("typed into the search box, it is search text and doesn't open the Fitness screen", async () => {
    const offline = (() => Promise.reject(new TypeError("fetch failed"))) as typeof globalThis.fetch;
    const ui = render(<App services={seeded(5, offline)} />);
    await tick(50);
    await press(ui, "/", "F");
    await tick(100);
    expect(ui.lastFrame()).toContain("/ F");
    expect(ui.lastFrame()).not.toContain("estimates, computed locally");
    ui.unmount();
  });
});
