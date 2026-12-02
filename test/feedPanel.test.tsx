import { describe, expect, test } from "vitest";
import type { SummaryActivity } from "../src/api/types.js";
import { KEY_BACKFILL_COMPLETE } from "../src/sync/engine.js";
import { athlete } from "./helpers/fixtures.js";
import { history } from "./helpers/fakeStrava.js";
import { signedInTokens, testServices, tmpHome } from "./helpers/services.js";

// Colour must be on before Ink's chalk loads (to tell the highlighted bar from the dimmed ones).
process.env.FORCE_COLOR = "3";
const { render } = await import("ink-testing-library");
const { App } = await import("../src/app.js");

const KEY = { down: "\u001B[B", enter: "\r", esc: "\u001B", right: "\u001B[C" };
const tick = (ms = 30) => new Promise((r) => setTimeout(r, ms));
const offline = (() => Promise.reject(new TypeError("fetch failed"))) as typeof globalThis.fetch;

// eslint-disable-next-line no-control-regex
const ANSI = /\u001B\[[0-9;]*m/g;
const strip = (s = "") => s.replace(ANSI, "");
const ACCENT = "38;2;252;76;2";

function services(acts: SummaryActivity[]) {
  const s = testServices(tmpHome({ tokens: signedInTokens() }), { fetch: offline });
  s.repo.saveAthlete(athlete({ bikes: [{ id: "b123", name: "Tarmac" }] }));
  s.repo.upsertActivities(acts);
  s.repo.setSyncState(KEY_BACKFILL_COMPLETE, "1");
  return s;
}

type UI = ReturnType<typeof render>;

function resize(ui: UI, columns: number, rows?: number) {
  Object.defineProperty(ui.stdout, "columns", { value: columns, configurable: true });
  if (rows !== undefined) Object.defineProperty(ui.stdout, "rows", { value: rows, configurable: true });
  ui.stdout.emit("resize");
}

async function sized(acts: SummaryActivity[], columns: number, rows: number) {
  const ui = render(<App services={services(acts)} />);
  resize(ui, columns, rows);
  await tick(50);
  return ui;
}

async function press(ui: UI, ...keys: string[]) {
  for (const k of keys) {
    ui.stdin.write(k);
    await tick(k === KEY.esc ? 120 : 15);
  }
}

const frame = (ui: UI) => strip(ui.lastFrame());
const lines = (ui: UI) => frame(ui).split("\n");
const selected = (ui: UI) => lines(ui).find((l) => l.includes("›"));
const header = (ui: UI) => lines(ui).find((l) => l.includes("Name"))!;
/** Ride names in the table, top to bottom: the first on each line (the card's title is in the panel, to the right). */
const order = (ui: UI) => lines(ui).flatMap((l) => (/Activity \d+/.exec(l.split("│")[1] ?? "")?.[0] ?? []));

/** The panel's part of a raw (coloured) line: after the table's frame and the panel's left border. */
function panelPart(raw: string): string {
  const parts = raw.split("│");
  return parts.slice(3).join("│");
}

/** Visible columns (within the panel) of block characters drawn in the accent colour. */
function accentColumns(raw: string): number[] {
  const cols: number[] = [];
  let accent = false;
  let col = 0;
  for (const m of panelPart(raw).matchAll(/(\u001B\[[0-9;]*m)|([^\u001B])/gu)) {
    if (m[1]) {
      const code = m[1].slice(2, -1);
      if (code.includes(ACCENT)) accent = true;
      else if (/(^|;)(39|0)$/.test(code) || code === "" || code.includes("38;2;")) accent = false;
      continue;
    }
    if (accent && /[▁▂▃▄▅▆▇█]/.test(m[2]!)) cols.push(col);
    col++;
  }
  return cols;
}

/** The chart's bottom bar row (the line above its axis row), raw. */
function bottomBarRow(ui: UI): string {
  const plain = lines(ui);
  const raw = ui.lastFrame()!.split("\n");
  const title = plain.findIndex((l) => l.includes("Weekly "));
  const stats = plain.findIndex((l, i) => i > title && /avg .*\/wk/.test(l));
  return raw[stats - 2]!;
}

/** `n` rides, one every `days` days, the newest on 27 Nov 2026. */
const spaced = (n: number, days: number, over: (i: number) => Partial<SummaryActivity> = () => ({})) =>
  history(n, { stepHours: 24 * days }).map((a, i) => ({ ...a, ...over(i) }));

describe("feed: side panel", () => {
  test("shown at 160 columns with the slim table; not at 119", async () => {
    const ui = await sized(spaced(20, 1), 160, 30);
    expect(frame(ui)).toContain("all rides");
    expect(frame(ui)).toContain("Weekly distance");
    expect(frame(ui)).not.toContain("12 weeks");
    const h = header(ui);
    for (const t of ["Date", "Type", "Name", "Dist", "Time", "Elev"]) expect(h).toContain(t);
    for (const t of ["Speed", "HR", "Power", "PRs", "RE"]) expect(h).not.toContain(t);
    // the table's frame runs the feed's full height: from the first feed row to the last
    const l = lines(ui);
    expect(l[2]).toMatch(/^ ╭─ Rides · 20/);
    expect(l[30 - 4]).toMatch(/^ ╰─/);
    resize(ui, 119);
    await tick();
    expect(frame(ui)).toContain("Weekly distance · 12 weeks");
    expect(frame(ui)).not.toContain("all rides");
    expect(header(ui)).toContain("Speed");
    ui.unmount();
  });

  test("the panels follow a filter and a search", async () => {
    const acts = spaced(10, 1, (i) => (i < 3 ? { sport_type: "VirtualRide", name: `Zwift ${i + 1}`, kilojoules: 600 } : {}));
    const ui = await sized(acts, 160, 30);
    expect(frame(ui)).toMatch(/10\s+[\d,.]+ km/);
    await press(ui, "f", KEY.down, KEY.right, KEY.enter); // type → indoor
    expect(frame(ui)).toContain("indoor · *Strava");
    expect(frame(ui)).toContain("Weekly time");
    expect(frame(ui)).toContain("avg power");
    expect(frame(ui)).toMatch(/│ 3\s/);
    await press(ui, "f", KEY.down, KEY.right, KEY.right, KEY.right, KEY.right, KEY.right, KEY.right, KEY.right, KEY.enter); // back to all
    await press(ui, "/", "Z", "w", KEY.enter);
    expect(frame(ui)).toContain('all rides · "Zw"');
    expect(frame(ui)).toMatch(/│ 3\s+[\d,.]+ km/);
    ui.unmount();
  });

  test("under date sort the selected week's bar is highlighted, and the chart pans with j and G", async () => {
    // A ride every 3 days for about two and a half years: far more weeks than fit.
    const ui = await sized(spaced(300, 3), 160, 30);
    const before = accentColumns(bottomBarRow(ui));
    expect(before).toHaveLength(1); // only the latest week
    const stats = () => lines(ui).find((l) => /avg .*\/wk/.test(l))!;
    expect(stats()).toMatch(/this week .* · avg .* · \w{3}–Nov/);
    await press(ui, "j", "j", "j");
    expect(accentColumns(bottomBarRow(ui))).toHaveLength(1);
    await press(ui, "G");
    // The oldest ride's week is now the first bar in view, at the chart's indent.
    expect(accentColumns(bottomBarRow(ui))).toEqual([2]);
    expect(stats()).toContain("'24");
    // opening the ride and coming back keeps the chart where it was
    const panned = frame(ui);
    await press(ui, KEY.enter, KEY.esc);
    expect(frame(ui)).toBe(panned);
    ui.unmount();
  });

  test("no highlight under a distance sort, and the chart rests on the latest weeks", async () => {
    const ui = await sized(spaced(300, 3), 160, 30);
    await press(ui, "G");
    expect(frame(ui)).toContain("'24");
    // Distance column: Date → Type → Name → Dist
    await press(ui, KEY.right, KEY.right, KEY.right, "s");
    expect(header(ui)).toContain("▼Dist");
    const accents = accentColumns(bottomBarRow(ui));
    expect(accents.length).toBeGreaterThan(20); // every bar
    expect(lines(ui).find((l) => /avg .*\/wk/.test(l))).toMatch(/this week .* · \w{3}–Nov/);
    ui.unmount();
  });

  test("a filter change returns a panned chart to the latest weeks", async () => {
    const ui = await sized(spaced(300, 3), 160, 30);
    await press(ui, "G");
    expect(frame(ui)).toContain("'24");
    await press(ui, "f", KEY.right, KEY.right, KEY.right, KEY.enter); // date → this year
    expect(frame(ui)).toContain("this year");
    expect(lines(ui).find((l) => /avg .*\/wk/.test(l))).not.toContain("'2");
    ui.unmount();
  });

  test("the calendar shows at 50 rows, not at 30", async () => {
    const tall = await sized(spaced(40, 1), 160, 50);
    expect(frame(tall)).toContain("Calendar");
    expect(lines(tall).filter((l) => /^[MTWFS] /.test(panelPart(l)))).toHaveLength(7);
    tall.unmount();
    const short = await sized(spaced(40, 1), 160, 30);
    expect(frame(short)).not.toContain("Calendar");
    short.unmount();
  });

  test("the ride card follows the selection", async () => {
    const acts = spaced(5, 1, (i) => ({ average_heartrate: 140 + i, max_heartrate: 170, pr_count: i === 1 ? 2 : 0 }));
    const ui = await sized(acts, 160, 30);
    expect(frame(ui)).toContain("╭─ Activity 1 ");
    expect(frame(ui)).toContain("HR 140 / 170");
    await press(ui, "j");
    expect(frame(ui)).toContain("╭─ Activity 2 ");
    expect(frame(ui)).toContain("HR 141 / 170");
    expect(frame(ui)).toContain("★ 2 PRs");
    expect(frame(ui)).toContain("Thu 26 Nov · road · Tarmac");
    ui.unmount();
  });

  test("resizing across 120 columns keeps the selection and an open search", async () => {
    const ui = await sized(spaced(60, 1), 100, 40);
    await press(ui, ...Array(29).fill("j"));
    expect(selected(ui)).toContain("Activity 30");
    resize(ui, 140);
    await tick();
    expect(frame(ui)).toContain("all rides");
    expect(frame(ui)).not.toContain("12 weeks");
    expect(selected(ui)).toContain("Activity 30");
    resize(ui, 100);
    await tick();
    await press(ui, "/", "A", "c", "t");
    resize(ui, 140);
    await tick();
    await press(ui, "i", "v", "i", "t", "y", " ", "3", "0");
    expect(frame(ui)).toContain('all rides · "Activity 30"');
    expect(frame(ui)).toContain("Rides · 1");
    ui.unmount();
  });
});

describe("feed: sort menu", () => {
  const hr = [130, 170, 150, 120];
  const acts = () => spaced(4, 1, (i) => ({ average_heartrate: hr[i], distance: [40_000, 10_000, 30_000, 20_000][i] }));

  test("sort by a hidden field: HR, highest first, shown in the summary", async () => {
    const ui = await sized(acts(), 160, 30);
    await press(ui, "j", "j"); // Activity 3
    await press(ui, "S");
    expect(frame(ui)).toContain("Sort by");
    expect(frame(ui)).toMatch(/› Date ▼/);
    await press(ui, ...Array(7).fill("j"), KEY.enter);
    expect(frame(ui)).not.toContain("Sort by");
    expect(frame(ui)).toContain("sort: HR ▼");
    expect(order(ui)).toEqual(["Activity 2", "Activity 3", "Activity 1", "Activity 4"]);
    expect(selected(ui)).toContain("Activity 3");
    ui.unmount();
  });

  test("choosing the current sort field reverses it", async () => {
    const ui = await sized(acts(), 160, 30);
    await press(ui, KEY.right, KEY.right, KEY.right, "s"); // distance, descending
    expect(order(ui)).toEqual(["Activity 1", "Activity 3", "Activity 4", "Activity 2"]);
    await press(ui, "S");
    expect(frame(ui)).toMatch(/› Distance ▼/);
    await press(ui, KEY.enter);
    expect(order(ui)).toEqual(["Activity 2", "Activity 4", "Activity 3", "Activity 1"]);
    expect(header(ui)).toContain("▲Dist");
    ui.unmount();
  });

  test("Esc closes the menu without changing the sort; other keys don't act while it's open", async () => {
    const ui = await sized(acts(), 160, 30);
    await press(ui, "S", ...Array(10).fill("j"));
    expect(frame(ui)).toMatch(/› RE/);
    await press(ui, "s", "/", KEY.esc);
    expect(frame(ui)).not.toContain("Sort by");
    expect(frame(ui)).not.toContain("sort:");
    expect(header(ui)).toContain("Date ▼");
    expect(selected(ui)).toContain("Activity 1");
    expect(order(ui)).toEqual(["Activity 1", "Activity 2", "Activity 3", "Activity 4"]);
    ui.unmount();
  });

  test("help lists S", async () => {
    const ui = await sized(acts(), 160, 40);
    await press(ui, "?");
    expect(frame(ui)).toContain("sort menu");
    ui.unmount();
  });
});
