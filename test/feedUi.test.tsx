import { render } from "ink-testing-library";
import stringWidth from "string-width";
import { describe, expect, test, vi } from "vitest";
import type { SummaryActivity } from "../src/api/types.js";
import { App } from "../src/app.js";
import { MARKER_WIDTH } from "../src/components/Table.js";
import { COLUMNS, effectiveCursor, layoutColumns } from "../src/feed/columns.js";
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

/**
 * Widen the terminal so full ride names fit next to every column (the default
 * 100 leaves the name 10 cells). 119 is the widest the feed gets without the side panel.
 */
async function widen(ui: ReturnType<typeof render>, columns = 119) {
  Object.defineProperty(ui.stdout, "columns", { value: columns, configurable: true });
  ui.stdout.emit("resize");
  await tick();
}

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
    await widen(ui);
    await press(ui, "k");
    expect(selected(ui.lastFrame())).toContain("Activity 1 ");
    // 24 rows: compact band, 10 visible (see feedLayout)
    await press(ui, ...Array(10).fill("j"));
    expect(selected(ui.lastFrame())).toContain("Activity 11");
    expect(ui.lastFrame()).not.toContain("Activity 1 ");
    await press(ui, "G");
    expect(selected(ui.lastFrame())).toContain("Activity 100");
    await press(ui, "g", KEY.pgdn);
    expect(selected(ui.lastFrame())).toContain("Activity 11");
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
    await widen(ui);
    await press(ui, "f");
    expect(ui.lastFrame()).toContain("Filters");
    await press(ui, KEY.down, "\u001B[C", KEY.enter); // type → indoor
    expect(ui.lastFrame()).toContain("filters: indoor");
    expect(ui.lastFrame()).not.toContain("Outdoor Gran Fondo");
    await press(ui, "/", "g", "r", "a", "n", KEY.enter);
    expect(ui.lastFrame()).toContain("Zwift Gran Fondo");
    expect(ui.lastFrame()).not.toContain("Zwift recovery");
    ui.unmount();
  });

  test("type filter: choosing mtb lists only mtb rides", async () => {
    const g = gated();
    const s = seeded(0, g.fetch);
    s.repo.upsertActivities([
      activity({ id: 1, name: "Road loop", sport_type: "Ride", start_date: "2026-11-27T08:00:00Z", start_date_local: "2026-11-27T08:00:00Z" }),
      activity({ id: 2, name: "Trail blast", sport_type: "MountainBikeRide", start_date: "2026-11-26T08:00:00Z", start_date_local: "2026-11-26T08:00:00Z" }),
      activity({ id: 3, name: "Zwift climb", sport_type: "VirtualRide", start_date: "2026-11-25T08:00:00Z", start_date_local: "2026-11-25T08:00:00Z" }),
      activity({ id: 4, name: "Forest singletrack", sport_type: "MountainBikeRide", start_date: "2026-11-24T08:00:00Z", start_date_local: "2026-11-24T08:00:00Z" }),
    ]);
    const ui = render(<App services={s} />);
    await widen(ui);
    // all → indoor → outdoor → road → mtb
    await press(ui, "f", KEY.down, ...Array(4).fill("\u001B[C"), KEY.enter);
    const f = ui.lastFrame()!;
    expect(f).toContain("filters: mtb");
    expect(f).toContain("Trail blast");
    expect(f).toContain("Forest singletrack");
    expect(f).not.toContain("Road loop");
    expect(f).not.toContain("Zwift climb");
    await press(ui, "f");
    expect(ui.lastFrame()!.split("\n").find((l) => l.includes("Type"))).toMatch(/Type\s+mtb/);
    ui.unmount();
  });

  test("vim keys choose a filter: f, j, l×4, Enter sets the type to mtb", async () => {
    const g = gated();
    const s = seeded(0, g.fetch);
    s.repo.upsertActivities([
      activity({ id: 1, name: "Road loop", sport_type: "Ride", start_date: "2026-11-27T08:00:00Z", start_date_local: "2026-11-27T08:00:00Z" }),
      activity({ id: 2, name: "Trail blast", sport_type: "MountainBikeRide", start_date: "2026-11-26T08:00:00Z", start_date_local: "2026-11-26T08:00:00Z" }),
    ]);
    const ui = render(<App services={s} />);
    await widen(ui);
    // all → indoor → outdoor → road → mtb; j and l don't reach the feed while the panel is open.
    await press(ui, "f", "j", "l", "l", "l", "l", KEY.enter);
    const f = ui.lastFrame()!;
    expect(f).toContain("filters: mtb");
    expect(f).toContain("Trail blast");
    expect(f).not.toContain("Road loop");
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
    await press(ui, "f", KEY.down, "\u001B[C", "\u001B[C", KEY.enter); // type → outdoor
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
    setColumns(119);
    await tick();
    expect(ui.lastFrame()).toContain("Speed");
    expect(ui.lastFrame()).toContain("RE");
    ui.unmount();
  });
});

describe("feed: weekly band and frames", () => {
  const offline = (() => Promise.reject(new TypeError("fetch failed"))) as typeof globalThis.fetch;
  /** A month label at the start of the axis row, inside the band's border. */
  const AXIS = /^\s*│\s+(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\b/m;

  async function sized(columns: number, rows: number) {
    const ui = render(<App services={seeded(5, offline)} />);
    Object.defineProperty(ui.stdout, "columns", { value: columns, configurable: true });
    Object.defineProperty(ui.stdout, "rows", { value: rows, configurable: true });
    ui.stdout.emit("resize");
    await tick(50);
    return ui;
  }

  test("full band on a tall terminal: title, axis row, stats, and a titled table frame", async () => {
    const ui = await sized(100, 40);
    const f = ui.lastFrame()!;
    expect(f).toContain("Weekly distance · 12 weeks");
    // The tallest week's total sits alone on the row above the bars.
    const lines = f.split("\n");
    const title = lines.findIndex((l) => l.includes("Weekly distance"));
    expect(lines[title + 1]).toMatch(/^\s*│\s+\d+ km\s+│$/);
    expect(lines[title + 2]).toMatch(/█/);
    expect(f).toMatch(AXIS);
    expect(f).toMatch(/this week .* avg .*\/wk/);
    expect(f).toContain("Rides · 5");
    expect(f).not.toMatch(/12 weeks [▁▂▃▄▅▆▇█]/); // no sparkline line
    ui.unmount();
  });

  test("compact band at 24 rows: no axis row", async () => {
    const ui = await sized(100, 24);
    const f = ui.lastFrame()!;
    expect(f).toContain("Weekly distance · 12 weeks");
    expect(f).not.toMatch(AXIS);
    expect(f).toContain("Rides · 5");
    ui.unmount();
  });

  test("sparkline line and no frames on a short terminal", async () => {
    const ui = await sized(100, 20);
    const f = ui.lastFrame()!;
    expect(f).toMatch(/12 weeks [▁▂▃▄▅▆▇█]{12}/);
    expect(f).not.toContain("╭─");
    expect(f).not.toContain("Rides ·");
    ui.unmount();
  });

  test("the summary line sits inside the table's frame", async () => {
    const ui = await sized(100, 40);
    await press(ui, "/", "A", "c", "t", "i", "v", "i", "t", "y", " ", "3", KEY.enter);
    const line = ui.lastFrame()!.split("\n").find((l) => l.includes("search:"))!;
    expect(line).toMatch(/^\s*│\s*search: Activity 3/);
    expect(ui.lastFrame()).toContain("Rides · 1");
    ui.unmount();
  });

  test("at 60 columns rows stay inside the frame and no line is wider than the terminal", async () => {
    const ui = await sized(60, 40);
    const lines = ui.lastFrame()!.split("\n");
    expect(Math.max(...lines.map((l) => stringWidth(l)))).toBeLessThanOrEqual(60);
    // The selected row (and its highlight) ends before the frame's right edge.
    expect(lines.find((l) => l.includes("›"))!.trimEnd()).toMatch(/│$/);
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

describe("feed: sorting", () => {
  const RIGHT = "\u001B[C";
  const LEFT = "\u001B[D";
  const offline = (() => Promise.reject(new TypeError("fetch failed"))) as typeof globalThis.fetch;
  /** history(n) with per-ride overrides, by index (0 = newest). */
  const rides = (n: number, over: (i: number) => Partial<SummaryActivity>) =>
    history(n).map((a, i) => ({ ...a, ...over(i) }));
  const withRides = (acts: SummaryActivity[], fetch = offline) => {
    const s = seeded(0, fetch);
    s.repo.upsertActivities(acts);
    return s;
  };
  /** Ride names in on-screen order. */
  const order = (frame = "") => [...frame.matchAll(/Activity \d+/g)].map((m) => m[0]);
  const header = (frame = "") => frame.split("\n").find((l) => l.includes("Name"))!;
  /** 102 columns: just wide enough that the framed table keeps every column, Type included. */
  const show = async (s: ReturnType<typeof seeded>) => {
    const ui = render(<App services={s} />);
    await widen(ui, 102);
    return ui;
  };

  test("s sorts by the cursor column, and again reverses it", async () => {
    const elev = [200, 1800, 50, 900];
    const ui = await show(withRides(rides(4, (i) => ({ total_elevation_gain: elev[i] }))));
    await tick(50);
    expect(header(ui.lastFrame())).toContain("Date ▼");
    await press(ui, ...Array(5).fill(RIGHT), "s");
    expect(header(ui.lastFrame())).toContain("▼Elev");
    expect(header(ui.lastFrame())).not.toContain("Date ▼");
    expect(order(ui.lastFrame())).toEqual(["Activity 2", "Activity 4", "Activity 1", "Activity 3"]);
    await press(ui, "s");
    expect(header(ui.lastFrame())).toContain("▲Elev");
    expect(order(ui.lastFrame())).toEqual(["Activity 3", "Activity 1", "Activity 4", "Activity 2"]);
    ui.unmount();
  });

  test("← from Name lands on Type, then Date, and stops there; moving the cursor alone doesn't re-sort", async () => {
    const ui = await show(withRides(rides(3, (i) => ({ total_elevation_gain: [1, 3, 2][i] }))));
    await tick(50);
    const before = order(ui.lastFrame());
    await press(ui, RIGHT, RIGHT, RIGHT, RIGHT, RIGHT);
    expect(order(ui.lastFrame())).toEqual(before);
    expect(header(ui.lastFrame())).toContain("Date ▼");
    // Elev → Time → Dist → Name → Type: s acts on Type
    await press(ui, LEFT, LEFT, LEFT, LEFT, "s");
    expect(header(ui.lastFrame())).toContain("Type ▲");
    // Type → Date, then Date stays put: s acts on Date, then reverses it
    await press(ui, LEFT, LEFT, "s");
    expect(header(ui.lastFrame())).toContain("Date ▼");
    expect(order(ui.lastFrame())).toEqual(before);
    await press(ui, "s");
    expect(header(ui.lastFrame())).toContain("Date ▲");
    expect(order(ui.lastFrame())).toEqual([...before].reverse());
    ui.unmount();
  });

  test("s on Type sorts in the filter's order, indoor first, and again reverses it", async () => {
    const sport = ["Ride", "MountainBikeRide", "GravelRide", "VirtualRide", "Ride", "MountainBikeRide"];
    const ui = await show(withRides(rides(6, (i) => ({ sport_type: sport[i] }))));
    await tick(50);
    await press(ui, RIGHT, "s");
    expect(header(ui.lastFrame())).toContain("Type ▲");
    expect(order(ui.lastFrame())).toEqual(["Activity 4", "Activity 1", "Activity 5", "Activity 3", "Activity 2", "Activity 6"]);
    await press(ui, "s");
    expect(header(ui.lastFrame())).toContain("Type ▼");
    expect(order(ui.lastFrame())).toEqual(["Activity 2", "Activity 6", "Activity 3", "Activity 1", "Activity 5", "Activity 4"]);
    ui.unmount();
  });

  test("the selected ride stays selected after a sort", async () => {
    const dist = [40_000, 50_000, 120_000, 30_000, 60_000];
    const ui = await show(withRides(rides(5, (i) => ({ distance: dist[i] }))));
    await tick(50);
    await press(ui, "j", "j");
    expect(selected(ui.lastFrame())).toContain("Activity 3");
    await press(ui, RIGHT, RIGHT, RIGHT, "s");
    expect(selected(ui.lastFrame())).toContain("Activity 3");
    expect(order(ui.lastFrame())[0]).toBe("Activity 3");
    ui.unmount();
  });

  test("a ride that moves far down is scrolled into view", async () => {
    // Activity 1 (selected, newest) lands on row 300 of 400 when sorted by distance
    const dist = (i: number) => (i === 0 ? 150_000 : i <= 300 ? 200_000 + i : 1_000 + i);
    const ui = await show(withRides(rides(400, (i) => ({ distance: dist(i) }))));
    await tick(50);
    expect(selected(ui.lastFrame())).toContain("Activity 1 ");
    await press(ui, RIGHT, RIGHT, RIGHT, "s");
    expect(selected(ui.lastFrame())).toContain("Activity 1 ");
    expect(order(ui.lastFrame())).not.toContain("Activity 301");
    ui.unmount();
  });

  test("s typed into the search box is search text", async () => {
    const ui = await show(withRides(rides(3, () => ({}))));
    await tick(50);
    const before = order(ui.lastFrame());
    await press(ui, "/", "s");
    expect(ui.lastFrame()).toContain("/ s");
    await press(ui, KEY.esc);
    expect(header(ui.lastFrame())).toContain("Date ▼");
    expect(order(ui.lastFrame())).toEqual(before);
    ui.unmount();
  });

  test("Esc clears the search but keeps the sort; Date again restores newest first", async () => {
    const hr = [130, 170, 150, 160, 140];
    const ui = await show(withRides(rides(5, (i) => ({ average_heartrate: hr[i] }))));
    await tick(50);
    await press(ui, ...Array(7).fill(RIGHT), "s");
    expect(header(ui.lastFrame())).toContain("▼HR");
    await press(ui, "/", "y", " ", "4", KEY.enter);
    expect(order(ui.lastFrame())).toEqual(["Activity 4"]);
    await press(ui, KEY.esc);
    expect(order(ui.lastFrame())).toEqual(["Activity 2", "Activity 4", "Activity 3", "Activity 5", "Activity 1"]);
    expect(header(ui.lastFrame())).toContain("▼HR");
    await press(ui, ...Array(7).fill(LEFT), "s");
    expect(header(ui.lastFrame())).toContain("Date ▼");
    expect(order(ui.lastFrame())).toEqual(["Activity 1", "Activity 2", "Activity 3", "Activity 4", "Activity 5"]);
    ui.unmount();
  });

  test("a sorted column dropped on a narrow terminal keeps the sort and shows it in the summary", async () => {
    const re = [10, 90, 50];
    const ui = await show(withRides(rides(3, (i) => ({ suffer_score: re[i] }))));
    await tick(50);
    await press(ui, ...Array(10).fill(RIGHT), "s");
    expect(header(ui.lastFrame())).toContain("▼RE");
    const sorted = order(ui.lastFrame());
    expect(sorted).toEqual(["Activity 2", "Activity 3", "Activity 1"]);
    Object.defineProperty(ui.stdout, "columns", { value: 60, configurable: true });
    ui.stdout.emit("resize");
    await tick();
    expect(ui.lastFrame()).toContain("sort: RE ▼");
    expect(order(ui.lastFrame())).toEqual(sorted);
    // s acts on the nearest visible column to the left of RE
    const layout = layoutColumns(60 - 2 - MARKER_WIDTH);
    const col = COLUMNS.find((c) => c.id === effectiveCursor("effort", layout))!;
    expect(col.id).not.toBe("effort");
    await press(ui, "s");
    expect(ui.lastFrame()).not.toContain("sort:");
    expect(header(ui.lastFrame())).toContain(col.align === "right" ? `▼${col.title}` : `${col.title} ▼`);
    ui.unmount();
  });

  test("a ride stored by sync lands at its sorted row, and the selection is kept", async () => {
    const dist = [40_000, 50_000, 120_000, 30_000];
    const acts = rides(4, (i) => ({ distance: dist[i] }));
    const g = gated(acts);
    const s = withRides(acts, g.fetch);
    g.fs.state.activities = [
      ...acts,
      activity({ id: 999, name: "Activity 999", distance: 80_000, start_date: "2026-11-28T09:00:00Z", start_date_local: "2026-11-28T09:00:00Z" }),
    ];
    const ui = await show(s);
    await widen(ui);
    await tick(50);
    await press(ui, RIGHT, RIGHT, RIGHT, "s"); // Activity 3, 2, 1, 4; Activity 1 (selected) stays selected
    expect(selected(ui.lastFrame())).toContain("Activity 1 ");
    g.release();
    await vi.waitFor(() => expect(ui.lastFrame()).toContain("Activity 999"));
    expect(order(ui.lastFrame())).toEqual(["Activity 3", "Activity 999", "Activity 2", "Activity 1", "Activity 4"]);
    expect(selected(ui.lastFrame())).toContain("Activity 1 ");
    ui.unmount();
  });

  test("the sort and cursor survive opening a ride; help lists the keys", async () => {
    const hr = [130, 170, 150];
    const g = gated(rides(3, (i) => ({ average_heartrate: hr[i] })));
    const s = withRides(rides(3, (i) => ({ average_heartrate: hr[i] })), g.fetch);
    const ui = await show(s);
    await tick(50);
    await press(ui, ...Array(7).fill(RIGHT), "s", "s");
    expect(header(ui.lastFrame())).toContain("▲HR");
    const before = ui.lastFrame();
    await press(ui, KEY.enter);
    expect(ui.lastFrame()).toContain("[1 Overview]");
    await press(ui, KEY.esc);
    expect(ui.lastFrame()).toBe(before);
    await press(ui, "s"); // still on HR: reverses it
    expect(header(ui.lastFrame())).toContain("▼HR");
    await press(ui, "?");
    expect(ui.lastFrame()).toContain("choose column");
    expect(ui.lastFrame()).toContain("sort by column / reverse");
    ui.unmount();
  });
});
