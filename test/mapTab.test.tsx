import polyline from "@mapbox/polyline";
import { render } from "ink-testing-library";
import stringWidth from "string-width";
import { describe, expect, test, vi } from "vitest";
import { App } from "../src/app.js";
import type { StreamSet, StreamType, StreamValues, SummaryActivity } from "../src/api/types.js";
import { FRAME } from "../src/components/Frame.js";
import { GUTTER } from "../src/render/chart.js";
import type { RideDetailState } from "../src/hooks/useRideDetail.js";
import { MARKERS, drawRoute, fitted, pan, routeFor } from "../src/render/map.js";
import { RouteMap, buildMapData } from "../src/screens/RideDetail/RouteMap.js";
import { axisFor, buildChartData, moveByColumns, readoutAt } from "../src/screens/RideDetail/chartData.js";
import { KEY_BACKFILL_COMPLETE } from "../src/sync/engine.js";
import { athlete } from "./helpers/fixtures.js";
import { fakeStrava } from "./helpers/fakeStrava.js";
import { HR_ZONES, INDOOR, OUTDOOR } from "./helpers/rides.js";
import { signedInTokens, testServices, tmpHome } from "./helpers/services.js";

const KEY = { enter: "\r", down: "\u001B[B" };
const tick = (ms = 30) => new Promise((r) => setTimeout(r, ms));
const seq = <T,>(n: number, f: (i: number) => T): T[] => Array.from({ length: n }, (_, i) => f(i));
const BRAILLE = /[⠁-⣿]/;

type Ui = ReturnType<typeof render>;
const frame = (ui: Ui) => ui.lastFrame() ?? "";
const lines = (ui: Ui) => frame(ui).split("\n");
const legend = (ui: Ui) => lines(ui).find((l) => l.includes(" start") && !l.includes("▸")) ?? "";
/** The map frame's title line, which carries the zoom and the colour metric. */
const title = (ui: Ui) => lines(ui).find((l) => l.includes("╭─ Map ·")) ?? "";
/** A framed row's content, without the shell's padding column and the frame's side borders. */
const inside = (l: string) => l.replace(/^ │/, "").replace(/│$/, "");
const readout = (ui: Ui) => lines(ui).find((l) => l.includes("▸")) ?? "";
/** The map's rows, inside the frame: between the readout and the legend. */
const mapRows = (ui: Ui) => {
  const ls = lines(ui);
  const top = ls.findIndex((l) => l.includes("▸"));
  const bottom = ls.findIndex((l) => l.includes(" start") && !l.includes("▸"));
  return ls.slice(top + 1, bottom).map(inside);
};

async function press(ui: Ui, ...keys: string[]) {
  for (const k of keys) {
    ui.stdin.write(k);
    await tick(20);
  }
}

function sized(ui: Ui, rows: number, columns = 100) {
  Object.defineProperty(ui.stdout, "rows", { value: rows, configurable: true });
  Object.defineProperty(ui.stdout, "columns", { value: columns, configurable: true });
  ui.stdout.emit("resize");
}

/** An hour heading east, bending north then back south: a ride from one town to another. */
const latlng = seq(3600, (t) => [51.5 + 0.05 * Math.sin((Math.PI * t) / 3599), -0.4 + (0.3 * t) / 3599] as [number, number]);
const outdoorStreams: StreamSet = {
  ...OUTDOOR.streams,
  latlng,
  velocity_smooth: seq(3600, (t) => 6 + (t % 300) / 100),
  grade_smooth: seq(3600, (t) => Math.sin(t / 200) * 6),
};
const { heartrate: _hr, ...noHeartRate } = outdoorStreams;
/** Watopia-ish: real coordinates in the Pacific. */
const zwiftStreams: StreamSet = {
  ...INDOOR.streams,
  latlng: seq(3600, (t) => [-11.64 + 0.02 * Math.cos(t / 500), 166.95 + 0.03 * Math.sin(t / 500)] as [number, number]),
};
const summaryPolyline = polyline.encode(
  Array.from({ length: 40 }, (_, i): [number, number] => [51.5 + 0.05 * Math.sin((Math.PI * i) / 39), -0.4 + (0.3 * i) / 39]),
);
const withPolyline: SummaryActivity = { ...OUTDOOR.summary, map: { id: "a1", summary_polyline: summaryPolyline } };

const offline = (() => Promise.reject(new TypeError("fetch failed"))) as typeof globalThis.fetch;
/** Activity requests never complete: the detail and streams stay loading. */
const hanging = (base: typeof globalThis.fetch) =>
  (async (input: string | URL | Request, init?: RequestInit) => {
    if (String(input).includes("/activities/")) return new Promise<Response>(() => undefined);
    return base(input, init);
  }) as typeof globalThis.fetch;

function setup(opts: { streams?: Record<number, StreamSet>; fetch?: (base: typeof globalThis.fetch) => typeof globalThis.fetch; outdoor?: SummaryActivity } = {}) {
  const rides: SummaryActivity[] = [opts.outdoor ?? OUTDOOR.summary, INDOOR.summary];
  const fs = fakeStrava(rides, { zones: HR_ZONES, details: { 1: OUTDOOR.detail, 2: INDOOR.detail } });
  const s = testServices(tmpHome({ tokens: signedInTokens() }), { fetch: opts.fetch ? opts.fetch(fs.fetch) : fs.fetch });
  s.repo.saveAthlete(athlete({ ftp: 250, bikes: [{ id: "b123", name: "Tarmac" }] }));
  s.repo.upsertActivities(rides);
  s.repo.setSyncState(KEY_BACKFILL_COMPLETE, "1");
  s.repo.saveZones(HR_ZONES);
  for (const [id, st] of Object.entries(opts.streams ?? {})) {
    const f = Number(id) === 1 ? OUTDOOR : INDOOR;
    s.repo.saveActivityDetail(f.summary.id, f.detail);
    s.repo.saveStreams(f.summary.id, st);
  }
  return s;
}

/** Open a ride (0 = Hilly Loop, 1 = Zwift Climb) on the given tab. */
async function open(ui: Ui, index = 0, tab = "2") {
  await tick(50);
  await press(ui, ...Array(index).fill(KEY.down), KEY.enter, tab);
}

const getter = (st: StreamSet) => <K extends StreamType>(t: K) => st[t] as StreamValues[K] | undefined;

describe("map tab", () => {
  test("an outdoor ride: the route with start and finish, uncoloured at 1×", async () => {
    const ui = render(<App services={setup({ streams: { 1: outdoorStreams } })} />);
    sized(ui, 40);
    await open(ui);
    const f = frame(ui);
    expect(f).toContain("[2 Map]");
    expect(f).toMatch(BRAILLE);
    expect(f).toContain(MARKERS.start);
    expect(f).toContain(MARKERS.finish);
    expect(legend(ui)).toContain("colour: none · c to change");
    expect(title(ui)).toMatch(/^ ╭─ Map · 1× ─/);
    expect(legend(ui)).not.toContain("×");
    // The cursor at the start, and the readout above the map.
    expect(f).toContain(MARKERS.cursor);
    expect(readout(ui)).toContain("0:00:00");
    for (const l of lines(ui)) expect(stringWidth(l)).toBeLessThanOrEqual(100);
    // The frame, readout, map (height − 4) and legend fill the tab exactly: 40 rows − 10 of chrome (from 30 rows, a blank line above the tab bar).
    const ls = lines(ui);
    const top = ls.findIndex((l) => l.includes("╭─ Map"));
    const bottom = ls.findIndex((l) => l.includes("╰"));
    expect(bottom - top + 1).toBe(40 - 10);
    expect(mapRows(ui)).toHaveLength(40 - 10 - FRAME - 2);
    ui.unmount();
  });

  test("c cycles speed → heart rate → grade → none, with no power outdoors", async () => {
    const ui = render(<App services={setup({ streams: { 1: outdoorStreams } })} />);
    sized(ui, 40);
    await open(ui);
    await press(ui, "c");
    expect(legend(ui)).toContain("Speed");
    expect(legend(ui)).toContain("km/h");
    await press(ui, "c");
    expect(legend(ui)).toContain("Heart rate");
    await press(ui, "c");
    expect(legend(ui)).toContain("Grade");
    expect(legend(ui)).toContain("−8%");
    expect(legend(ui)).toContain("+8%");
    await press(ui, "c");
    expect(legend(ui)).toContain("colour: none");
    ui.unmount();
  });

  test("heart rate is skipped on a ride without a heart-rate monitor", async () => {
    const ui = render(<App services={setup({ streams: { 1: noHeartRate } })} />);
    sized(ui, 40);
    await open(ui);
    await press(ui, "c");
    expect(legend(ui)).toContain("Speed");
    await press(ui, "c");
    expect(legend(ui)).toContain("Grade");
    ui.unmount();
  });

  test("the heart-rate legend shows the range and the gradient", async () => {
    const heartrate = seq(3600, (t) => (t < 100 ? 100 : t < 400 ? 112 : t < 3200 ? 112 + ((t - 400) * 59) / 2800 : t < 3500 ? 171 : 185));
    const ui = render(<App services={setup({ streams: { 1: { ...outdoorStreams, heartrate } } })} />);
    sized(ui, 40);
    await open(ui);
    await press(ui, "c", "c");
    expect(legend(ui)).toMatch(/Heart rate 112 bpm █{6} 171 bpm/);
    expect(title(ui)).toContain("Map · 1× · Heart rate");
    ui.unmount();
  });

  test("+ twice is 4×, and 0 resets to the whole route", async () => {
    const ui = render(<App services={setup({ streams: { 1: outdoorStreams } })} />);
    sized(ui, 40);
    await open(ui);
    const fittedMap = frame(ui);
    await press(ui, "+", "=");
    expect(title(ui)).toContain("4×");
    // The ends are out of view at 4× around the middle.
    expect(mapRows(ui).join("\n")).not.toContain(MARKERS.finish);
    await press(ui, "-");
    expect(title(ui)).toContain("2×");
    await press(ui, "+", "+", "L", "K");
    expect(title(ui)).toContain("8×");
    await press(ui, "0");
    expect(title(ui)).toContain("1×");
    expect(frame(ui)).toBe(fittedMap);
    ui.unmount();
  });

  test("l five times on the map, then the Charts tab shows the cursor five columns in", async () => {
    const ui = render(<App services={setup({ streams: { 1: outdoorStreams } })} />);
    sized(ui, 40);
    await open(ui);
    const before = frame(ui);
    await press(ui, "l", "l", "l", "l", "l");
    expect(frame(ui)).not.toBe(before);
    const data = buildChartData(getter(outdoorStreams), { indoor: false, units: "metric" })!;
    const ax = axisFor(data, "distance");
    const index = [1, 1, 1, 1, 1].reduce((i, n) => moveByColumns(ax, i, n, 98 - FRAME - GUTTER), 0);
    const expected = readoutAt(data, index, "metric").map((e) => e.value ?? "—").join(" · ");
    expect(readout(ui)).toContain(expected);
    await press(ui, "3");
    expect(frame(ui)).toContain("[3 Charts]");
    expect(readout(ui)).toContain(expected);
    ui.unmount();
  });

  test("at 16×, moving the cursor out of view re-centres on it", async () => {
    const ui = render(<App services={setup({ streams: { 1: outdoorStreams } })} />);
    sized(ui, 40);
    await open(ui);
    await press(ui, "+", "+", "+", "+");
    expect(title(ui)).toContain("16×");
    // At the middle of the route, the cursor (at the start) is off the view.
    expect(frame(ui)).not.toContain(MARKERS.cursor);
    await press(ui, "G");
    expect(frame(ui)).toContain(MARKERS.cursor);
    expect(title(ui)).toContain("16×");
    expect(readout(ui)).toContain("0:59:59");
    await press(ui, "g");
    expect(frame(ui)).toContain(MARKERS.cursor);
    expect(readout(ui)).toContain("0:00:00");
    ui.unmount();
  });

  test("a trainer ride without GPS: Indoor ride — no route", async () => {
    const ui = render(<App services={setup({ streams: { 2: INDOOR.streams } })} />);
    sized(ui, 40);
    await open(ui, 1);
    expect(frame(ui)).toContain("Indoor ride — no route");
    expect(frame(ui)).not.toMatch(BRAILLE);
    ui.unmount();
  });

  test("a Zwift ride's virtual route is drawn like any other, with power colouring", async () => {
    const ui = render(<App services={setup({ streams: { 2: zwiftStreams } })} />);
    sized(ui, 40);
    await open(ui, 1);
    expect(frame(ui)).toMatch(BRAILLE);
    // Power is offered indoors: HR, then power (no speed or grade streams).
    await press(ui, "c", "c");
    expect(legend(ui)).toContain("Power");
    ui.unmount();
  });

  test("offline with a summary polyline: drawn uncoloured, with the reason and r in the legend", async () => {
    const ui = render(<App services={setup({ fetch: () => offline, outdoor: withPolyline })} />);
    sized(ui, 40);
    await open(ui);
    await vi.waitFor(() => expect(legend(ui)).toContain("you're offline"));
    expect(legend(ui)).toContain("Couldn't load the streams");
    expect(legend(ui)).toContain("r to retry");
    expect(frame(ui)).toMatch(BRAILLE);
    expect(frame(ui)).toContain(MARKERS.start);
    // c leaves it uncoloured, and no cursor: l does nothing.
    const before = frame(ui);
    await press(ui, "c", "l", "l", "G");
    expect(frame(ui)).toBe(before);
    expect(frame(ui)).not.toContain(MARKERS.cursor);
    ui.unmount();
  });

  test("streams loading with a summary polyline: drawn at once, no cursor", async () => {
    const ui = render(<App services={setup({ fetch: hanging, outdoor: withPolyline })} />);
    sized(ui, 40);
    await open(ui);
    expect(frame(ui)).toMatch(BRAILLE);
    expect(legend(ui)).toContain("Loading the ride's streams");
    await press(ui, "l");
    expect(frame(ui)).not.toContain(MARKERS.cursor);
    ui.unmount();
  });

  test("offline without any route: the reason and the r hint", async () => {
    const ui = render(<App services={setup({ fetch: () => offline })} />);
    sized(ui, 40);
    await open(ui);
    await vi.waitFor(() => expect(frame(ui)).toContain("you're offline"));
    expect(frame(ui)).toContain("to retry");
    expect(frame(ui)).not.toMatch(BRAILLE);
    ui.unmount();
  });

  test("a map area too small to draw has a note", () => {
    // The screen never gives the tab fewer than 4 rows, so render the tab with 5 (one map row inside the frame).
    const stream = getter(outdoorStreams);
    const rd = {
      data: { streamsFetchedAt: 1 } as unknown as RideDetailState["data"],
      status: {} as RideDetailState["status"],
      loading: false,
      stream,
    };
    const map = buildMapData(stream, { detail: null, summaryPolyline: null, indoor: false });
    const props = { rd, map, metric: null, viewport: null, cursor: 0, chart: null, units: "metric", indoor: false } as const;
    const small = render(<RouteMap {...props} width={60} height={5} />);
    expect(small.lastFrame()).toContain("too small to show the map");
    small.unmount();
    const ok = render(<RouteMap {...props} width={60} height={6} />);
    expect(ok.lastFrame()).toMatch(BRAILLE);
    ok.unmount();
  });

  test("a resize redraws at the new size and keeps the zoom", async () => {
    const ui = render(<App services={setup({ streams: { 1: outdoorStreams } })} />);
    sized(ui, 40);
    await open(ui);
    await press(ui, "+", "+", "K", "K", "K");
    sized(ui, 30, 80);
    await tick(50);
    expect(title(ui)).toContain("4×");
    // The same view (4×, panned north three times at the old size) drawn at the new size.
    const route = routeFor({ latlng })!;
    // Inside the frame: 98 − 2 columns, and 40 − 10 rows less the frame, readout and legend.
    const old = { columns: 96, rows: 26 };
    const v = [1, 2, 3].reduce((acc) => pan(acc, "north", route, old), { zoom: 4, centre: fitted(route).centre });
    const expected = drawRoute(route, { columns: 76, rows: 30 - 10 - FRAME - 2, viewport: v });
    if (!expected.fits) throw new Error("expected a map");
    const want = expected.cells.map((row) => row.map((c) => c.ch).join("").trimEnd());
    expect(want.join("")).toMatch(BRAILLE);
    expect(mapRows(ui).map((l) => l.trimEnd())).toEqual(want);
    for (const l of lines(ui)) expect(stringWidth(l)).toBeLessThanOrEqual(80);
    ui.unmount();
  });
});

describe("map state across tabs", () => {
  /** 10 m a second, so the ride is 36 km. */
  const long: StreamSet = { ...outdoorStreams, distance: seq(3600, (t) => t * 10) };

  test("the chart cursor at 30 km shows on the map at that point", async () => {
    const ui = render(<App services={setup({ streams: { 1: long } })} />);
    sized(ui, 40);
    await open(ui, 0, "3");
    const km = () => Number(/▸ (\d+\.\d) km/.exec(readout(ui))?.[1] ?? 0);
    while (km() < 25) await press(ui, "L");
    while (km() < 30) await press(ui, "l");
    expect(readout(ui)).toMatch(/▸ 30\.\d km/);
    const at = readout(ui);
    await press(ui, "2");
    // The same readout, inside the map's frame.
    expect(inside(readout(ui)).trim()).toBe(at.trim());

    // Where the marker should be: the sample at that distance on the same map (96 × (40 − 9 − 4), inside the frame).
    // 1 Hz streams: the sample is the readout's elapsed time.
    const [h, m, sec] = /· (\d+):(\d+):(\d+) ·/.exec(at)!.slice(1).map(Number) as [number, number, number];
    const index = h * 3600 + m * 60 + sec;
    const map = drawRoute(routeFor({ latlng: long.latlng })!, { columns: 96, rows: 27, viewport: null });
    if (!map.fits) throw new Error("expected a map");
    const cell = map.project(index)!;
    const ls = lines(ui);
    const top = ls.findIndex((l) => l.includes("▸")) + 1;
    const row = ls[top + cell.row]!;
    expect(row).toContain(MARKERS.cursor);
    const pad = ls[top - 1]!.indexOf("▸");
    expect(stringWidth(row.slice(0, row.indexOf(MARKERS.cursor))) - pad).toBe(cell.col);
    ui.unmount();
  });

  test("heart-rate colour and 4× are kept after switching to Overview and back", async () => {
    const ui = render(<App services={setup({ streams: { 1: outdoorStreams } })} />);
    sized(ui, 40);
    await open(ui);
    await press(ui, "c", "c", "+", "+");
    expect(legend(ui)).toContain("Heart rate");
    await press(ui, "1");
    expect(frame(ui)).toContain("[1 Overview]");
    await press(ui, "2");
    expect(legend(ui)).toContain("Heart rate");
    expect(title(ui)).toContain("4×");
    ui.unmount();
  });
});

describe("overview route map", () => {
  test("a 120-column terminal shows a 40-column Route frame beside Ride and Details, as tall as both, before streams load", async () => {
    const ui = render(<App services={setup({ fetch: hanging, outdoor: withPolyline })} />);
    sized(ui, 40, 120);
    await open(ui, 0, "1");
    const f = frame(ui);
    expect(f).toContain("[1 Overview]");
    expect(f).toContain(MARKERS.start);
    expect(f).toContain(MARKERS.finish);
    const ls = lines(ui);
    // The frame is the last 40 columns: 1 of padding, 77 for Ride and Details and 1 apart.
    const top = ls.findIndex((l) => l.includes("╭─ Route"));
    expect(ls[top]!.indexOf("╭─ Route")).toBe(1 + 77 + 1);
    expect(stringWidth(ls[top]!.slice(ls[top]!.indexOf("╭─ Route")))).toBe(40);
    // Its top is level with Ride's, and its bottom with Details'.
    expect(ls[top]).toContain("╭─ Ride");
    const bottom = ls.findIndex((l, i) => i > top && l.endsWith("╯") && l.slice(1 + 77 + 1).startsWith("╰"));
    expect(ls[bottom]!.slice(0, 1 + 77)).toMatch(/^ ╰─+╯$/);
    expect(ls.slice(top, bottom).some((l) => l.includes("╭─ Details"))).toBe(true);
    // The markers are inside the Route frame.
    const isMap = (ch: string) => BRAILLE.test(ch) || ch === MARKERS.start || ch === MARKERS.finish;
    const cols = ls.slice(top, bottom).flatMap((l) => [...l].map((ch, i) => (isMap(ch) ? stringWidth([...l].slice(0, i).join("")) : -1)).filter((i) => i >= 0));
    expect(Math.min(...cols)).toBeGreaterThan(1 + 77 + 1);
    expect(Math.max(...cols)).toBeLessThan(1 + 77 + 1 + 40 - 1);
    ui.unmount();
  });

  test("an 80-column terminal shows no map and no note", async () => {
    const ui = render(<App services={setup({ fetch: hanging, outdoor: withPolyline })} />);
    sized(ui, 40, 80);
    await open(ui, 0, "1");
    const f = frame(ui);
    expect(f).toContain("[1 Overview]");
    expect(f).not.toMatch(BRAILLE);
    expect(f).not.toContain(MARKERS.start);
    const body = f.split("\n").filter((l) => !l.includes("[1 Overview]"));
    expect(body.join("\n")).not.toMatch(/\bmap\b|route/i);
    ui.unmount();
  });
});
