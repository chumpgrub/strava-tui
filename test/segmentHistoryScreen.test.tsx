import { render } from "ink-testing-library";
import { describe, expect, test, vi } from "vitest";
import { App } from "../src/app.js";
import type { DetailedSegmentEffort, StreamSet, SummaryActivity } from "../src/api/types.js";
import { KEY_BACKFILL_COMPLETE } from "../src/sync/engine.js";
import { detail, effort, streams } from "./helpers/detail.js";
import { activity, athlete } from "./helpers/fixtures.js";
import { fakeStrava } from "./helpers/fakeStrava.js";
import { HR_ZONES, INDOOR, OUTDOOR } from "./helpers/rides.js";
import { signedInTokens, testServices, tmpHome } from "./helpers/services.js";

const KEY = { enter: "\r", esc: "\u001B" };
const tick = (ms = 30) => new Promise((r) => setTimeout(r, ms));

async function press(ui: ReturnType<typeof render>, ...keys: string[]) {
  for (const k of keys) {
    ui.stdin.write(k);
    await tick(k === KEY.esc ? 120 : 20);
  }
}

const frame = (ui: ReturnType<typeof render>) => ui.lastFrame() ?? "";
/** The first line containing `text`, skipping the ride's own header (its title, then the date line, above the tab bar). */
const line = (ui: ReturnType<typeof render>, text: string) => {
  const lines = frame(ui).split("\n");
  // A blank line may sit between the date line and the tab bar, depending on the terminal's height.
  let date = lines.findIndex((l) => l.includes("1 Overview")) - 1;
  if (lines[date]!.trim() === "") date -= 1;
  const title = date - 1;
  return lines.find((l, i) => i !== title && l.includes(text)) ?? "";
};

const BLOCKS = /[▁▂▃▄▅▆▇█]/;
const MARKERS_START = "▶";
const MARKERS_FINISH = "■";
const BRAILLE = /[\u2801-\u28FF]/;
/**
 * The chart's lines: the `★` row, the bar rows and the axis row. The `▲` is
 * plain only off the date labels; on a label it's an inverse character, which
 * the frame doesn't show.
 */
function chartLines(ui: ReturnType<typeof render>) {
  const lines = frame(ui).split("\n");
  const top = lines.findIndex((l) => BLOCKS.test(l));
  let end = top;
  while (end < lines.length && BLOCKS.test(lines[end]!)) end++;
  return { star: lines[top - 1] ?? "", bars: top < 0 ? [] : lines.slice(top, end), axis: lines[end] ?? "" };
}
const markerCol = (axis: string) => [...axis].indexOf("▲");
/** Columns of the bars in the bottom bar row (every bar has at least `▁` there). */
interface Bar {
  start: number;
  end: number;
  /** Where the bar's `★` and `▲` go. */
  mid: number;
}
/** The bars in the bottom bar row (every bar has at least `▁` there), as runs of block characters. */
function barCols(bottom: string): Bar[] {
  const out: Bar[] = [];
  [...bottom].forEach((ch, i) => {
    if (!BLOCKS.test(ch)) return;
    const last = out[out.length - 1];
    if (last && last.end === i - 1) last.end = i;
    else out.push({ start: i, end: i, mid: i });
  });
  for (const b of out) b.mid = b.start + Math.floor((b.end - b.start) / 2);
  return out;
}

/** OUTDOOR's "Col de Test" effort is on segment 11. */
const COL = { id: 11, name: "Col de Test", distance: 1500, average_grade: 4.2 };
const colEffort = (id: number, date: string, over: Partial<DetailedSegmentEffort> = {}) =>
  effort({ id, name: "Col de Test", segment: COL, start_date_local: `${date}T08:00:00Z`, ...over });

const day = (i: number) => new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10);
/** `n` rides from 1 January 2026, one a day, each with a Col de Test effort. */
const many = (n: number): Extra[] =>
  Array.from({ length: n }, (_, i) => ({
    id: 100 + i,
    name: `Climb ${i}`,
    date: day(i),
    efforts: [colEffort(1000 + i, day(i), { elapsed_time: 280 + (i % 9) })],
  }));

interface Extra {
  id: number;
  name: string;
  date: string;
  efforts: DetailedSegmentEffort[];
  indoor?: boolean;
  /** Leave the ride without detail. */
  bare?: boolean;
  /** Cache streams with a GPS track heading this way (7 m a sample, like the distance stream). */
  track?: "east" | "north";
  /** Override the cached streams' other types (an altitude, or `altitude: undefined`). */
  streamsOver?: Partial<StreamSet>;
}

/** 3600 samples of streams with a GPS track heading east or north from 45° N, 5° E. */
function trackStreams(dir: "east" | "north", over: Partial<StreamSet> = {}): StreamSet {
  const step = 7 / 111_320;
  const latlng = Array.from({ length: 3600 }, (_, i) =>
    dir === "north" ? ([45 + i * step, 5] as [number, number]) : ([45, 5 + (i * step) / Math.cos(Math.PI / 4)] as [number, number]),
  );
  return streams(3600, { latlng, ...over });
}

/** June Spin's altitude: level, then 0.2 m a sample over its effort (samples 1000..1200), so +40 m. */
const JUNE_CLIMB = Array.from({ length: 3600 }, (_, i) => 100 + 0.2 * Math.min(200, Math.max(0, i - 1000)));

/** A Col de Test effort over samples 1000..1200 (1.4 km) of a GPS-tracked ride. */
const tracked = (id: number, date: string, over: Partial<DetailedSegmentEffort> = {}) =>
  colEffort(id, date, { start_index: 1000, end_index: 1200, ...over });

/**
 * EARLIER with GPS: Lunch Climb heads east, June Spin north. June Spin's
 * effort has the densest data (201 samples over 1.4 km, against Lunch
 * Climb's 101 and Hilly Loop's 11 over 1.5 km), so the profile is its +40 m climb.
 */
const TRACKED: Extra[] = [
  {
    id: 3,
    name: "Lunch Climb",
    date: "2026-09-01",
    track: "east",
    efforts: [tracked(30, "2026-09-01", { elapsed_time: 272, end_index: 1100, distance: 1400 })],
  },
  {
    id: 4,
    name: "June Spin",
    date: "2026-06-03",
    track: "north",
    streamsOver: { altitude: JUNE_CLIMB },
    efforts: [tracked(40, "2026-06-03", { elapsed_time: 290, distance: 1400 })],
  },
];

/** The profile's rows: the three lines under the `Elevation` frame's top edge (the profile always has at least three). */
function profileRows(ui: ReturnType<typeof render>): string {
  const lines = frame(ui).split("\n");
  const at = lines.findIndex((l) => l.includes("╭─ Elevation"));
  return lines
    .slice(at + 1, at + 4)
    .map((l) => (l.match(/[\u2801-\u28FF]|[+-]?\d+ m/g) ?? []).join(""))
    .join("\n");
}
/** The map's drawing: braille and markers below the `Map` frame's top edge. */
function mapDrawing(ui: ReturnType<typeof render>): string {
  const lines = frame(ui).split("\n");
  const at = lines.findIndex((l) => l.includes("╭─ Map"));
  return (lines.slice(at + 1).join("\n").match(/[\u2801-\u28FF▶■◆]/g) ?? []).join("");
}

/** The braille dots and map markers on screen, in order: the panel's drawing (the chart has none). */
const drawing = (ui: ReturnType<typeof render>) => (frame(ui).match(/[\u2801-\u28FF▶■◆]/g) ?? []).join("");

const EARLIER: Extra[] = [
  { id: 3, name: "Lunch Climb", date: "2026-09-01", efforts: [colEffort(30, "2026-09-01", { elapsed_time: 272 })] },
  { id: 4, name: "June Spin", date: "2026-06-03", efforts: [colEffort(40, "2026-06-03", { elapsed_time: 290 })] },
];

const offline = (() => Promise.reject(new TypeError("fetch failed"))) as typeof globalThis.fetch;

function setup(opts: { extra?: Extra[]; indoorCached?: boolean; fetch?: typeof globalThis.fetch } = {}) {
  const summary = (x: Extra): SummaryActivity =>
    activity({
      id: x.id,
      name: x.name,
      start_date: `${x.date}T08:00:00Z`,
      start_date_local: `${x.date}T08:00:00Z`,
      ...(x.indoor ? { sport_type: "VirtualRide", type: "VirtualRide", trainer: true } : {}),
    });
  const extra = opts.extra ?? EARLIER;
  const rides: SummaryActivity[] = [OUTDOOR.summary, INDOOR.summary, ...extra.map(summary)];
  const s = testServices(tmpHome({ tokens: signedInTokens() }), { fetch: opts.fetch ?? offline });
  s.repo.saveAthlete(athlete({ ftp: 250 }));
  s.repo.upsertActivities(rides);
  s.repo.setSyncState(KEY_BACKFILL_COMPLETE, "1");
  s.repo.saveZones(HR_ZONES);
  s.repo.saveActivityDetail(1, OUTDOOR.detail);
  s.repo.saveStreams(1, OUTDOOR.streams);
  if (opts.indoorCached ?? true) s.repo.saveActivityDetail(2, INDOOR.detail);
  for (const x of extra) if (!x.bare) s.repo.saveActivityDetail(x.id, detail({ ...summary(x), segment_efforts: x.efforts }));
  for (const x of extra) if (x.track) s.repo.saveStreams(x.id, trackStreams(x.track, x.streamsOver));
  return { s, summary };
}

/** Open Hilly Loop (the newest ride) and its Segments tab. */
async function openSegments(ui: ReturnType<typeof render>) {
  await tick(50);
  await press(ui, KEY.enter, "4");
}

function resize(ui: ReturnType<typeof render>, rows: number, columns?: number) {
  Object.defineProperty(ui.stdout, "rows", { value: rows, configurable: true });
  if (columns !== undefined) Object.defineProperty(ui.stdout, "columns", { value: columns, configurable: true });
  ui.stdout.emit("resize");
}

describe("segment history", () => {
  test("Enter opens the history with the current ride's effort selected, and the fastest marked", async () => {
    const { s } = setup();
    const ui = render(<App services={s} />);
    await openSegments(ui);
    await press(ui, KEY.enter);
    const f = frame(ui);
    expect(f).toContain("Col de Test · 1.5 km · 4.2%");
    expect(f).toMatch(/3 efforts · ★ fastest 4:32 on Tue 1 Sep/);
    expect(f).not.toContain("not loaded yet");
    expect(line(ui, "Hilly Loop")).toContain("›");
    expect(line(ui, "Lunch Climb")).toContain("★");
    expect(line(ui, "Hilly Loop")).not.toContain("★");
    // newest first
    const order = ["Hilly Loop", "Lunch Climb", "June Spin"].map((n) => f.indexOf(n));
    expect(order).toEqual([...order].sort((a, b) => a - b));
    ui.unmount();
  });

  test("the chart is block bars in the order ridden, with ★ over the fastest and ▲ under the selected", async () => {
    const { s } = setup();
    const ui = render(<App services={s} />);
    await openSegments(ui);
    await press(ui, KEY.enter);
    const c = chartLines(ui);
    // The chart (left of the panel) has no braille.
    for (const l of [c.star, ...c.bars, c.axis]) expect([...l].slice(0, 64).join("")).not.toMatch(BRAILLE);
    expect(c.bars.length).toBeGreaterThanOrEqual(2);
    const cols = barCols(c.bars[c.bars.length - 1]!);
    // June (4:50), September (4:32), November (5:00): wide with few bars, evenly spaced, one gap column between
    expect(cols).toHaveLength(3);
    const w = cols[0]!.end - cols[0]!.start + 1;
    expect(w).toBe(8);
    expect(cols.map((b) => b.end - b.start + 1)).toEqual([w, w, w]);
    expect(cols[1]!.start - cols[0]!.end).toBe(2);
    expect(cols[2]!.start - cols[1]!.end).toBe(2);
    // September is tallest (full to the top), with the ★ above its middle
    expect(c.bars[0]!.slice(cols[1]!.start, cols[1]!.end + 1)).toBe("█".repeat(w));
    expect(c.star.indexOf("★")).toBe(cols[1]!.mid);
    // y labels: the fastest at the top, the slowest at the bottom
    expect(c.bars[0]).toContain("4:32");
    expect(c.bars[c.bars.length - 1]).toContain("5:00");
    // the first date; the last doesn't fit beside it
    expect(c.axis.indexOf("Wed 3 Jun")).toBe(cols[0]!.start);
    ui.unmount();
  });

  test("▲ marks the selected effort's bar", async () => {
    // 20 bars: the first date covers the first 5 bars, the last date the last 5
    const { s } = setup({ extra: many(19) });
    const ui = render(<App services={s} />);
    await openSegments(ui);
    await press(ui, KEY.enter);
    const c = chartLines(ui);
    const cols = barCols(c.bars[c.bars.length - 1]!);
    expect(cols).toHaveLength(20);
    expect(c.axis.indexOf("Thu 1 Jan")).toBe(cols[0]!.start);
    expect(c.axis.indexOf("Fri 20 Nov")).toBe(cols[19]!.end - 9);
    await press(ui, "j", "j", "j", "j", "j");
    expect(markerCol(chartLines(ui).axis)).toBe(cols[14]!.mid);
    ui.unmount();
  });

  test("Esc returns to the Segments table with its selection; a second Esc goes to the feed", async () => {
    const { s } = setup();
    const ui = render(<App services={s} />);
    await openSegments(ui);
    await press(ui, "j", KEY.enter);
    expect(frame(ui)).toContain("Sprint Lane");
    expect(frame(ui)).toContain("1 effort");
    // one effort: no chart, and a note
    expect(frame(ui)).toContain("A chart needs at least two efforts");
    expect(frame(ui)).not.toContain("▲");
    await press(ui, KEY.esc);
    expect(frame(ui)).toContain("╭─ Segments · 3 · 1 PR ");
    expect(line(ui, "Sprint Lane")).toContain("›");
    await press(ui, KEY.esc);
    expect(frame(ui)).not.toContain("[4 Segments]");
    expect(frame(ui)).toContain("Hilly Loop");
    ui.unmount();
  });

  test("switching tabs closes it: 3 then 4 shows the table", async () => {
    const { s } = setup();
    const ui = render(<App services={s} />);
    await openSegments(ui);
    await press(ui, KEY.enter);
    expect(frame(ui)).toContain("3 efforts");
    await press(ui, "3");
    expect(frame(ui)).toContain("[3 Charts]");
    await press(ui, "4");
    expect(frame(ui)).toContain("╭─ Segments · 3 · 1 PR ");
    expect(frame(ui)).not.toContain("3 efforts");
    ui.unmount();
  });

  test("power shows on indoor efforts only", async () => {
    const extra: Extra[] = [
      { id: 3, name: "Zwift Col", date: "2026-09-01", indoor: true, efforts: [colEffort(30, "2026-09-01", { average_watts: 230 })] },
      { id: 4, name: "June Spin", date: "2026-06-03", efforts: [colEffort(40, "2026-06-03", { average_watts: 180 })] },
    ];
    const { s } = setup({ extra });
    const ui = render(<App services={s} />);
    await openSegments(ui);
    await press(ui, KEY.enter);
    expect(frame(ui)).toContain("Power");
    expect(line(ui, "Zwift Col")).toContain("230 W");
    expect(line(ui, "June Spin")).not.toMatch(/\d W/);
    ui.unmount();
  });

  test("the coverage note counts rides without detail", async () => {
    const { s } = setup({ indoorCached: false });
    const ui = render(<App services={s} />);
    await openSegments(ui);
    await press(ui, KEY.enter);
    expect(frame(ui)).toContain("· 1 ride not loaded yet");
    ui.unmount();
  });

  test("a short terminal drops the chart and keeps the table", async () => {
    const { s } = setup();
    const ui = render(<App services={s} />);
    resize(ui, 18);
    await openSegments(ui);
    await press(ui, KEY.enter);
    expect(frame(ui)).not.toContain("▲");
    for (const n of ["Hilly Loop", "Lunch Climb", "June Spin"]) expect(frame(ui)).toContain(n);
    ui.unmount();
  });

  test("j moves the selection, and the chart marker one bar to the left", async () => {
    const { s } = setup();
    const ui = render(<App services={s} />);
    await openSegments(ui);
    await press(ui, KEY.enter);
    await press(ui, "j");
    expect(line(ui, "Lunch Climb")).toContain("›");
    await press(ui, "G");
    expect(line(ui, "June Spin")).toContain("›");
    await press(ui, "g");
    expect(line(ui, "Hilly Loop")).toContain("›");
    ui.unmount();

    const many20 = setup({ extra: many(19) });
    const ui2 = render(<App services={many20.s} />);
    await openSegments(ui2);
    await press(ui2, KEY.enter, "j", "j", "j", "j", "j");
    const c = chartLines(ui2);
    const cols = barCols(c.bars[c.bars.length - 1]!);
    expect(markerCol(c.axis)).toBe(cols[14]!.mid);
    await press(ui2, "j");
    expect(markerCol(chartLines(ui2).axis)).toBe(cols[13]!.mid);
    ui2.unmount();
  });

  test("with more efforts than fit, G scrolls the chart to the oldest", async () => {
    const { s } = setup({ extra: many(80) });
    const ui = render(<App services={s} />);
    await openSegments(ui);
    await press(ui, KEY.enter);
    const open = chartLines(ui);
    const openCols = barCols(open.bars[open.bars.length - 1]!);
    expect(openCols.length).toBeLessThan(82);
    expect(open.axis).toContain("Fri 20 Nov");
    expect(open.axis).not.toContain("Thu 1 Jan");
    await press(ui, "G");
    expect(line(ui, "Climb 0")).toContain("›");
    const c = chartLines(ui);
    const cols = barCols(c.bars[c.bars.length - 1]!);
    expect(cols).toEqual(openCols);
    expect(c.axis.indexOf("Thu 1 Jan")).toBe(cols[0]!.start);
    expect(c.axis).not.toContain("Fri 20 Nov");
    // The selection is the leftmost bar: five bars to the right, the ▲ is past the date label.
    await press(ui, "k", "k", "k", "k", "k");
    const after = chartLines(ui);
    expect(after.bars).toEqual(c.bars);
    expect(markerCol(after.axis)).toBe(cols[5]!.mid);
    ui.unmount();
  });

  describe("spacing", () => {
    /** The screen's lines, and the summary line's index. */
    const lines = (ui: ReturnType<typeof render>) => {
      const ls = frame(ui).split("\n");
      return { ls, summary: ls.findIndex((l) => /efforts? ·/.test(l)) };
    };
    /** The line under the chart's axis row. */
    const underAxis = (ui: ReturnType<typeof render>) => {
      const { ls } = lines(ui);
      return ls[ls.indexOf(chartLines(ui).axis) + 1]!;
    };
    /** The `Efforts` frame's part of a line: up to and including its right border. */
    const effortsPart = (l: string) => l.slice(0, l.indexOf("│", 2) + 1);

    test("at 120×40: a blank line above the level frames, and one between the axis and the table", async () => {
      const { s } = setup({ extra: TRACKED });
      const ui = render(<App services={s} />);
      resize(ui, 40, 120);
      await openSegments(ui);
      await press(ui, KEY.enter);
      const { ls, summary } = lines(ui);
      expect(ls[summary + 1]!.trim()).toBe("");
      expect(ls[summary + 2]).toContain("╭─ Efforts");
      expect(ls[summary + 2]).toContain("╭─ Elevation");
      expect(frame(ui)).toContain("╭─ Map");
      // The chart at its full height: 7 bar rows.
      expect(chartLines(ui).bars).toHaveLength(7);
      expect(effortsPart(underAxis(ui))).toMatch(/^ │\s+│$/);
      const { ls: after } = lines(ui);
      expect(after[after.indexOf(underAxis(ui)) + 1]).toMatch(/│\s+Date\s+Ride/);
      ui.unmount();
    });

    test("at 27 rows: only the blank line above the frames, with the chart at its full height", async () => {
      const { s } = setup({ extra: TRACKED });
      const ui = render(<App services={s} />);
      resize(ui, 27, 120);
      await openSegments(ui);
      await press(ui, KEY.enter);
      const { ls, summary } = lines(ui);
      expect(ls[summary + 1]!.trim()).toBe("");
      expect(ls[summary + 2]).toContain("╭─ Efforts");
      expect(ls[summary + 2]).toContain("╭─ Elevation");
      expect(chartLines(ui).bars).toHaveLength(7);
      expect(underAxis(ui)).toMatch(/│\s+Date\s+Ride/);
      ui.unmount();
    });

    test("at 80×24: no blank lines, and the chart as tall as before", async () => {
      const { s } = setup({ extra: TRACKED });
      const ui = render(<App services={s} />);
      resize(ui, 24, 80);
      await openSegments(ui);
      await press(ui, KEY.enter);
      const { ls, summary } = lines(ui);
      expect(ls[summary + 1]).toContain("╭─ Efforts");
      expect(ls[summary + 1]).toContain("╭─ Elevation");
      expect(chartLines(ui).bars).toHaveLength(5);
      expect(underAxis(ui)).toMatch(/│\s+Date\s+Ride/);
      ui.unmount();
    });

    test("a single effort at 120×40: the blank line above the frames, none under the note", async () => {
      const { s } = setup({ extra: TRACKED });
      const ui = render(<App services={s} />);
      resize(ui, 40, 120);
      await openSegments(ui);
      await press(ui, "j", KEY.enter);
      const { ls, summary } = lines(ui);
      expect(ls[summary + 1]!.trim()).toBe("");
      expect(ls[summary + 2]).toContain("╭─ Efforts");
      expect(ls[summary + 3]).toContain("A chart needs at least two efforts");
      expect(ls[summary + 4]).toMatch(/│\s+Date\s+Ride/);
      ui.unmount();
    });

    test("G and g keep the selected row in view with the blank lines shown", async () => {
      const { s } = setup({ extra: many(80) });
      const ui = render(<App services={s} />);
      resize(ui, 40, 120);
      await openSegments(ui);
      await press(ui, KEY.enter);
      expect(lines(ui).ls[lines(ui).summary + 1]!.trim()).toBe("");
      await press(ui, "G");
      expect(line(ui, "Climb 0 ")).toContain("›");
      await press(ui, "g");
      expect(line(ui, "Hilly Loop")).toContain("›");
      ui.unmount();
    });
  });

  describe("segment panel", () => {
    test("at 100 columns: profile and map with the segment's ▶ and ■, beside a narrower table", async () => {
      const { s } = setup({ extra: TRACKED });
      const ui = render(<App services={s} />);
      resize(ui, 30);
      await openSegments(ui);
      await press(ui, KEY.enter, "j");
      expect(line(ui, "Lunch Climb")).toContain("›");
      const f = frame(ui);
      expect(f).toContain(MARKERS_START);
      expect(f).toContain(MARKERS_FINISH);
      expect(f).toMatch(/\d+ m /);
      expect(f).not.toContain("No GPS route");
      // The table row ends well left of the panel.
      expect(line(ui, "Lunch Climb").indexOf("4:32")).toBeLessThan(64);
      ui.unmount();
    });

    test("the profile is the segment's, from the densest effort: it stays as j moves the map", async () => {
      const { s } = setup({ extra: TRACKED });
      const ui = render(<App services={s} />);
      resize(ui, 30);
      await openSegments(ui);
      await press(ui, KEY.enter);
      // Hilly Loop selected: no GPS, but the profile is June Spin's climb.
      expect(line(ui, "Hilly Loop")).toContain("›");
      const profile = profileRows(ui);
      expect(profile).toContain("+40 m");
      await press(ui, "j");
      expect(line(ui, "Lunch Climb")).toContain("›");
      const east = mapDrawing(ui);
      expect(east).toContain(MARKERS_START);
      expect(profileRows(ui)).toBe(profile);
      await press(ui, "j");
      expect(line(ui, "June Spin")).toContain("›");
      expect(mapDrawing(ui)).not.toBe(east);
      expect(profileRows(ui)).toBe(profile);
      ui.unmount();
    });

    test("a flat segment is drawn on a 10 m scale", async () => {
      // Only Hilly Loop has streams: its altitude varies by under 2 m over the effort.
      const { s } = setup();
      const ui = render(<App services={s} />);
      resize(ui, 30);
      await openSegments(ui);
      await press(ui, KEY.enter);
      expect(frame(ui)).toContain("+10 m");
      expect(frame(ui)).toMatch(/ 0 m /);
      ui.unmount();
    });

    test("a ride without cached streams still shows the profile from another effort", async () => {
      const extra: Extra[] = [{ ...TRACKED[0]!, track: undefined }, TRACKED[1]!];
      const { s } = setup({ extra });
      const ui = render(<App services={s} />);
      resize(ui, 30);
      await openSegments(ui);
      await press(ui, KEY.enter, "j");
      expect(line(ui, "Lunch Climb")).toContain("›");
      expect(frame(ui)).toContain("Can't show the segment");
      expect(profileRows(ui)).toContain("+40 m");
      ui.unmount();
    });

    test("no altitude on any ride: a note in place of the profile, and the map as usual", async () => {
      const extra = TRACKED.map((x) => ({ ...x, streamsOver: { altitude: undefined } }));
      const { s } = setup({ extra });
      s.repo.saveStreams(1, { ...OUTDOOR.streams, altitude: undefined });
      const ui = render(<App services={s} />);
      resize(ui, 30);
      await openSegments(ui);
      await press(ui, KEY.enter, "j");
      expect(frame(ui)).toContain("No elevation data for this");
      expect(frame(ui)).not.toMatch(/[+-]?\d+ m /);
      expect(mapDrawing(ui)).toContain(MARKERS_START);
      ui.unmount();
    });

    test("+, - and ←/→ don't change the map", async () => {
      const { s } = setup({ extra: TRACKED });
      const ui = render(<App services={s} />);
      resize(ui, 30);
      await openSegments(ui);
      await press(ui, KEY.enter, "j");
      const before = drawing(ui);
      await press(ui, "+", "-", "\u001B[D", "\u001B[C");
      expect(line(ui, "Lunch Climb")).toContain("›");
      expect(drawing(ui)).toBe(before);
      ui.unmount();
    });

    test("a ride without GPS shows the profile and a note in place of the map", async () => {
      const { s } = setup({ extra: TRACKED });
      const ui = render(<App services={s} />);
      resize(ui, 30);
      await openSegments(ui);
      await press(ui, KEY.enter);
      // Hilly Loop's streams have altitude but no latlng.
      expect(line(ui, "Hilly Loop")).toContain("›");
      expect(frame(ui)).toContain("No GPS route for this ride.");
      expect(frame(ui)).toMatch(/\d+ m /);
      expect(frame(ui)).not.toContain(MARKERS_START);
      ui.unmount();
    });

    test("a ride without cached streams: a note, and no request", async () => {
      let calls = 0;
      const counting = ((...args: Parameters<typeof offline>) => {
        calls++;
        return offline(...args);
      }) as typeof globalThis.fetch;
      const { s } = setup({ fetch: counting });
      const ui = render(<App services={s} />);
      resize(ui, 30);
      await openSegments(ui);
      await press(ui, KEY.enter);
      await tick(100);
      const before = calls;
      await press(ui, "j");
      await tick(100);
      expect(line(ui, "Lunch Climb")).toContain("›");
      expect(frame(ui)).toContain("Can't show the segment");
      expect(calls).toBe(before);
      ui.unmount();
    });

    test("streams saved for the selected ride while open replace the note with the map", async () => {
      const extra: Extra[] = [{ ...TRACKED[0]!, track: undefined }, TRACKED[1]!];
      const set = trackStreams("east");
      const fetch = (async (input: string | URL | Request) => {
        const url = String(input);
        if (url.includes("/activities/3/streams"))
          return new Response(JSON.stringify(Object.fromEntries(Object.entries(set).map(([k, data]) => [k, { data }]))), { status: 200 });
        if (url.includes("/athlete/activities")) return new Promise<Response>(() => undefined);
        return offline(input);
      }) as typeof globalThis.fetch;
      const { s } = setup({ extra, fetch });
      const ui = render(<App services={s} />);
      resize(ui, 30);
      await openSegments(ui);
      await press(ui, KEY.enter, "j");
      expect(frame(ui)).toContain("Can't show the segment");
      await s.detail.load(3, { priority: "background", streamsOnly: true });
      await vi.waitFor(() => expect(frame(ui)).toContain(MARKERS_START), { timeout: 1000 });
      expect(frame(ui)).not.toContain("Can't show the segment");
      expect(line(ui, "Lunch Climb")).toContain("›");
      ui.unmount();
    });

    test("at 70 columns there's no panel, and the table uses the full width", async () => {
      const { s } = setup({ extra: TRACKED });
      const ui = render(<App services={s} />);
      resize(ui, 30, 70);
      await openSegments(ui);
      await press(ui, KEY.enter, "j");
      expect(frame(ui)).not.toContain(MARKERS_START);
      expect(frame(ui)).not.toMatch(/\d+ m /);
      expect(drawing(ui)).toBe("");
      expect(line(ui, "Lunch Climb").indexOf("4:32")).toBeGreaterThanOrEqual(46);
      ui.unmount();
    });

    test("a single effort shows the panel next to the chart note", async () => {
      const { s } = setup({ extra: TRACKED });
      const ui = render(<App services={s} />);
      resize(ui, 30);
      await openSegments(ui);
      await press(ui, "j", KEY.enter);
      expect(frame(ui)).toContain("1 effort");
      expect(frame(ui)).toContain("A chart needs at least two efforts");
      expect(frame(ui)).toContain("No GPS route for this ride.");
      ui.unmount();
    });
  });

  test("opening the history sends no request", async () => {
    let calls = 0;
    const counting = ((...args: Parameters<typeof offline>) => {
      calls++;
      return offline(...args);
    }) as typeof globalThis.fetch;
    const { s } = setup({ fetch: counting });
    const ui = render(<App services={s} />);
    await openSegments(ui);
    await tick(100);
    const before = calls;
    await press(ui, KEY.enter);
    await tick(100);
    expect(frame(ui)).toContain("3 efforts");
    expect(calls).toBe(before);
    ui.unmount();
  });

  test("a detail saved while the history is open adds its effort and keeps the selection", async () => {
    const extra: Extra[] = [...EARLIER, { id: 5, name: "May Day", date: "2026-05-01", bare: true, efforts: [] }];
    const { s, summary } = setup({ extra });
    const may = detail({ ...summary(extra[2]!), segment_efforts: [colEffort(50, "2026-05-01", { elapsed_time: 330 })] });
    const base = fakeStrava([], { details: {} });
    // The sync's list request never answers, so nothing is fetched until the test asks.
    const fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("/activities/5")) return new Response(JSON.stringify(may), { status: 200 });
      if (url.includes("/athlete/activities")) return new Promise<Response>(() => undefined);
      return base.fetch(input, init);
    }) as typeof globalThis.fetch;
    s.close();
    const t = setup({ extra, fetch });
    const ui = render(<App services={t.s} />);
    resize(ui, 30);
    await openSegments(ui);
    await press(ui, KEY.enter, "j");
    expect(frame(ui)).toContain("3 efforts");
    expect(frame(ui)).toContain("1 ride not loaded yet");
    expect(line(ui, "Lunch Climb")).toContain("›");
    const before = chartLines(ui);
    expect(barCols(before.bars[before.bars.length - 1]!)).toHaveLength(3);
    await t.s.detail.load(5, { priority: "background", detailOnly: true });
    await vi.waitFor(() => expect(frame(ui)).toContain("4 efforts"), { timeout: 1000 });
    expect(frame(ui)).toContain("May Day");
    expect(frame(ui)).not.toContain("not loaded yet");
    expect(line(ui, "Lunch Climb")).toContain("›");
    const after = chartLines(ui);
    const cols = barCols(after.bars[after.bars.length - 1]!);
    // May's bar goes in on the left; the ★ stays over September, now the third bar
    expect(cols).toHaveLength(4);
    expect(after.axis.indexOf("Fri 1 May")).toBe(cols[0]!.start);
    expect(after.star.indexOf("★")).toBe(cols[2]!.mid);
    ui.unmount();
  });

  test("help lists Enter for the segment history", async () => {
    const { s } = setup();
    const ui = render(<App services={s} />);
    await tick(50);
    await press(ui, KEY.enter, "?");
    expect(frame(ui)).toContain("segment history (Segments)");
    ui.unmount();
  });
});
