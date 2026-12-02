import { render } from "ink-testing-library";
import stringWidth from "string-width";
import { describe, expect, test, vi } from "vitest";
import { App } from "../src/app.js";
import type { StreamSet, StreamType, StreamValues, SummaryActivity } from "../src/api/types.js";
import { FRAME } from "../src/components/Frame.js";
import { GUTTER } from "../src/render/chart.js";
import { chartLayout } from "../src/screens/RideDetail/Charts.js";
import { axisFor, buildChartData, columnOf, moveByColumns, readoutAt } from "../src/screens/RideDetail/chartData.js";
import { KEY_BACKFILL_COMPLETE } from "../src/sync/engine.js";
import { athlete } from "./helpers/fixtures.js";
import { fakeStrava } from "./helpers/fakeStrava.js";
import { HR_ZONES, INDOOR, OUTDOOR } from "./helpers/rides.js";
import { signedInTokens, testServices, tmpHome } from "./helpers/services.js";

const KEY = { enter: "\r", down: "\u001B[B" };
const tick = (ms = 30) => new Promise((r) => setTimeout(r, ms));
const seq = (n: number, f: (i: number) => number) => Array.from({ length: n }, (_, i) => f(i));

type Ui = ReturnType<typeof render>;
const frame = (ui: Ui) => ui.lastFrame() ?? "";

async function press(ui: Ui, ...keys: string[]) {
  for (const k of keys) {
    ui.stdin.write(k);
    await tick(20);
  }
}

/** Outdoor (id 1) with speed, cadence and Strava-estimated watts on top of the fixture's HR and altitude. */
const outdoorStreams: StreamSet = {
  ...OUTDOOR.streams,
  velocity_smooth: seq(3600, () => 7),
  cadence: seq(3600, () => 88),
  watts: seq(3600, () => 180),
};
/** Indoor (id 2): HR, power, speed and cadence, no altitude. */
const indoorStreams: StreamSet = { ...INDOOR.streams, velocity_smooth: seq(3600, () => 8.3), cadence: seq(3600, () => 90) };

function setup(opts: { streams?: Record<number, StreamSet>; fetch?: typeof globalThis.fetch } = {}) {
  const rides: SummaryActivity[] = [OUTDOOR.summary, INDOOR.summary];
  const fs = fakeStrava(rides, { zones: HR_ZONES, details: { 1: OUTDOOR.detail, 2: INDOOR.detail } });
  const s = testServices(tmpHome({ tokens: signedInTokens() }), { fetch: opts.fetch ?? fs.fetch });
  s.repo.saveAthlete(athlete({ ftp: 250, bikes: [{ id: "b123", name: "Tarmac" }] }));
  s.repo.upsertActivities(rides);
  s.repo.setSyncState(KEY_BACKFILL_COMPLETE, "1");
  s.repo.saveZones(HR_ZONES);
  for (const [id, st] of Object.entries(opts.streams ?? {})) {
    const f = Number(id) === 1 ? OUTDOOR : INDOOR;
    s.repo.saveActivityDetail(f.summary.id, f.detail);
    s.repo.saveStreams(f.summary.id, st);
  }
  return { s, fs };
}

function sized(ui: Ui, rows: number, columns = 100) {
  Object.defineProperty(ui.stdout, "rows", { value: rows, configurable: true });
  Object.defineProperty(ui.stdout, "columns", { value: columns, configurable: true });
  ui.stdout.emit("resize");
}

/** Open a ride (0 = Hilly Loop, 1 = Zwift Climb) on the Charts tab. */
async function openCharts(ui: Ui, index = 0) {
  await tick(50);
  await press(ui, ...Array(index).fill(KEY.down), KEY.enter, "3");
}

const readout = (ui: Ui) => frame(ui).split("\n").find((l) => l.includes("▸")) ?? "";

describe("chartLayout", () => {
  test("framed when every chart gets 3 rows inside its frame; the remainder goes to the first", () => {
    // 31 rows: 29 after the readout and axis; 4 charts of 7 (5 inside), 1 over.
    expect(chartLayout(4, 31, 0)).toEqual({ rows: [6, 5, 5, 5], hidden: 0, framed: true });
    expect(chartLayout(4, 22, 0)).toEqual({ rows: [3, 3, 3, 3], hidden: 0, framed: true });
  });

  test("unframed when the frames don't all fit but the charts do", () => {
    expect(chartLayout(4, 21, 0)).toEqual({ rows: [6, 3, 3, 3], hidden: 0, framed: false });
    expect(chartLayout(4, 18, 0)).toEqual({ rows: [3, 3, 3, 3], hidden: 0, framed: false });
  });

  test("unframed with charts hidden from the bottom when even that doesn't fit", () => {
    // 15 rows: 13, less the note: 3 charts of 4.
    expect(chartLayout(5, 15, 0)).toEqual({ rows: [3, 3, 3], hidden: 2, framed: false });
    expect(chartLayout(2, 4, 0)).toEqual({ rows: [], hidden: 2, framed: false });
  });

  test("note rows come off the budget", () => {
    expect(chartLayout(4, 22, 1).framed).toBe(false);
  });
});

describe("charts tab", () => {
  test("tall enough: each chart in a frame titled with its name, the axis lined up under the plots", async () => {
    const { s } = setup({ streams: { 1: outdoorStreams } });
    const ui = render(<App services={s} />);
    sized(ui, 40);
    await openCharts(ui);
    const ls = frame(ui).split("\n");
    for (const label of ["Elevation", "Speed", "Heart rate", "Cadence"]) {
      expect(ls.some((l) => l.startsWith(` ╭─ ${label} `))).toBe(true);
    }
    // The y labels sit inside the frame's left border, and the axis's unit one column further in to match.
    const plot = ls.find((l) => l.includes("150 bpm"))!;
    const axis = ls.find((l) => /^\s+km 0/.test(l))!;
    expect(plot.indexOf("│")).toBe(1);
    expect(axis.indexOf("0")).toBe(plot.indexOf("150 bpm") + GUTTER - 1);
    ui.unmount();
  });

  test("too short to frame them all: the same charts unframed, each with its name above", async () => {
    const { s } = setup({ streams: { 1: outdoorStreams } });
    const ui = render(<App services={s} />);
    sized(ui, 9 + 19);
    await openCharts(ui);
    const f = frame(ui);
    expect(f).not.toContain("╭─");
    for (const label of ["Elevation", "Speed", "Heart rate", "Cadence"]) expect(f).toContain(`${" ".repeat(GUTTER)}${label}`);
    expect(f).not.toContain("hidden");
    ui.unmount();
  });

  test("outdoor ride: elevation, speed, HR and cadence against distance, no power", async () => {
    const { s } = setup({ streams: { 1: outdoorStreams } });
    const ui = render(<App services={s} />);
    sized(ui, 40);
    await openCharts(ui);
    const f = frame(ui);
    expect(f).toContain("[3 Charts]");
    for (const label of ["Elevation", "Speed", "Heart rate", "Cadence"]) expect(f).toContain(label);
    expect(f).not.toContain("Power");
    expect(f).toMatch(/[⠁-⣿]/);
    expect(f).toContain("km");
    expect(f).toContain("150 bpm");
    expect(f).toContain("130 bpm");
    expect(f).not.toContain("hidden");
    for (const l of f.split("\n")) expect(stringWidth(l)).toBeLessThanOrEqual(100);
    ui.unmount();
  });

  test("indoor ride: power, no elevation", async () => {
    const { s } = setup({ streams: { 2: indoorStreams } });
    const ui = render(<App services={s} />);
    sized(ui, 40);
    await openCharts(ui, 1);
    const f = frame(ui);
    for (const label of ["Speed", "Heart rate", "Power", "Cadence"]) expect(f).toContain(label);
    expect(f).not.toContain("Elevation");
    expect(f).toContain("200 W");
    ui.unmount();
  });

  test("x redraws against time", async () => {
    const { s } = setup({ streams: { 1: outdoorStreams } });
    const ui = render(<App services={s} />);
    await openCharts(ui);
    expect(frame(ui)).not.toContain("h:mm");
    await press(ui, "x");
    expect(frame(ui)).toContain("h:mm");
    expect(frame(ui)).toMatch(/0:(15|30)/);
    await press(ui, "x");
    expect(frame(ui)).not.toContain("h:mm");
    ui.unmount();
  });

  test("x on a ride without distance says so", async () => {
    const { distance: _, ...noDistance } = indoorStreams;
    const { s } = setup({ streams: { 2: noDistance } });
    const ui = render(<App services={s} />);
    await openCharts(ui, 1);
    expect(frame(ui)).toContain("h:mm");
    await press(ui, "x");
    expect(frame(ui)).toContain("Distance isn't available");
    ui.unmount();
  });

  test("the cursor moves by columns, stops at the end, and the readout follows", async () => {
    const { s } = setup({ streams: { 1: outdoorStreams } });
    const ui = render(<App services={s} />);
    await openCharts(ui);
    // What the readout should say after moving: from the same cursor helpers, at the default 100 columns.
    const data = buildChartData(<K extends StreamType>(t: K) => outdoorStreams[t] as StreamValues[K] | undefined, {
      indoor: false,
      units: "metric",
    })!;
    const ax = axisFor(data, "distance");
    // The plots are two columns narrower than the tab, framed or not.
    const plotColumns = 98 - FRAME - GUTTER;
    const expected = (index: number) => readoutAt(data, index, "metric").map((e) => e.value ?? "—").join(" · ");
    const at = (moves: number[]) => moves.reduce((i, n) => moveByColumns(ax, i, n, plotColumns), 0);

    expect(readout(ui)).toContain(expected(0));
    expect(readout(ui)).toContain("0:00:00");
    await press(ui, "l", "l", "l", "l", "l");
    expect(readout(ui)).toContain(expected(at([1, 1, 1, 1, 1])));
    expect(columnOf(ax, at([1, 1, 1, 1, 1]), plotColumns)).toBe(5);
    await press(ui, "L", "h");
    expect(readout(ui)).toContain(expected(at([1, 1, 1, 1, 1, 10, -1])));
    await press(ui, "G");
    expect(readout(ui)).toContain("25.2 km");
    expect(readout(ui)).toContain("0:59:59");
    await press(ui, "l");
    expect(readout(ui)).toContain("0:59:59");
    await press(ui, "g");
    expect(readout(ui)).toContain("0:00:00");
    ui.unmount();
  });

  test("the cursor is kept when switching tabs, and across the axis toggle", async () => {
    const { s } = setup({ streams: { 1: outdoorStreams } });
    const ui = render(<App services={s} />);
    await openCharts(ui);
    await press(ui, "L", "L", "L");
    const before = readout(ui);
    await press(ui, "4", "3");
    expect(readout(ui)).toBe(before);
    await press(ui, "x");
    expect(readout(ui)).toBe(before);
    ui.unmount();
  });

  test("a short terminal hides charts from the bottom", async () => {
    const { s } = setup({ streams: { 2: { ...indoorStreams, altitude: seq(3600, (i) => 100 + i / 100) } } });
    const ui = render(<App services={s} />);
    await openCharts(ui, 1);
    const f = frame(ui);
    for (const label of ["Elevation", "Speed", "Heart rate"]) expect(f).toContain(label);
    expect(f).not.toContain("Cadence");
    expect(f).toContain("2 charts are hidden");
    expect(f.split("\n").length).toBeLessThanOrEqual(24);
    ui.unmount();
  });
});

describe("charts tab: loading and missing data", () => {
  test("loading, then charts once streams arrive", async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const base = fakeStrava([OUTDOOR.summary, INDOOR.summary], {
      zones: HR_ZONES,
      details: { 1: OUTDOOR.detail },
      streams: { 1: outdoorStreams },
    });
    const fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      if (String(input).includes("/activities/")) await gate;
      return base.fetch(input, init);
    }) as typeof globalThis.fetch;
    const { s } = setup({ fetch });
    const ui = render(<App services={s} />);
    await openCharts(ui);
    expect(frame(ui)).toContain("Loading ride detail");
    release();
    await vi.waitFor(() => expect(frame(ui)).toContain("Heart rate"));
    ui.unmount();
  });

  test("offline without cached streams: the reason and the r hint", async () => {
    const offline = (() => Promise.reject(new TypeError("fetch failed"))) as typeof globalThis.fetch;
    const { s } = setup({ fetch: offline });
    const ui = render(<App services={s} />);
    await openCharts(ui);
    await vi.waitFor(() => expect(frame(ui)).toContain("you're offline"));
    expect(frame(ui)).toContain("to retry");
    ui.unmount();
  });

  test("a manual activity with empty streams has a note", async () => {
    const { s } = setup({ streams: { 1: {} } });
    const ui = render(<App services={s} />);
    await openCharts(ui);
    expect(frame(ui)).toContain("no stream data to chart");
    ui.unmount();
  });
});

describe("overview elevation profile", () => {
  test("labelled with max and min elevation in metric units", async () => {
    const altitude = seq(3600, (i) => 112 + (374 * Math.sin((Math.PI * i) / 3599)));
    const { s } = setup({ streams: { 1: { ...outdoorStreams, altitude } } });
    const ui = render(<App services={s} />);
    await tick(50);
    await press(ui, KEY.enter);
    const f = frame(ui);
    expect(f).toContain("[1 Overview]");
    expect(f).toContain("486 m");
    expect(f).toContain("112 m");
    expect(f).toMatch(/[⠁-⣿]/);
    expect(f).toContain("╭─ Elevation · ↑ 512 m · 112–486 m ");
    ui.unmount();
  });

  test("a trainer ride without altitude has no profile and no note", async () => {
    const { s } = setup({ streams: { 2: indoorStreams } });
    const ui = render(<App services={s} />);
    await tick(50);
    await press(ui, KEY.down, KEY.enter);
    const f = frame(ui);
    expect(f).toContain("[1 Overview]");
    expect(f).not.toMatch(/[⠁-⣿]/);
    expect(f).not.toMatch(/profile|altitude/i);
    ui.unmount();
  });
});
