import { describe, expect, test } from "vitest";
import { rowText } from "../src/render/braille.js";
import { GUTTER, ZERO_LINE_COLOR, axisRow, plotChart, TIME_STEPS, xTicks } from "../src/render/chart.js";

const range = (n: number) => Array.from({ length: n }, (_, i) => i);
const fmt = (v: number) => String(Math.round(v));

function plotted(r: ReturnType<typeof plotChart>) {
  if (!r.fits || r.empty) throw new Error("expected a plotted chart");
  return r;
}

/** Whether any dot is set in plot column `col` (cells), row `row`. */
const inked = (r: ReturnType<typeof plotted>, row: number, col: number) => r.cells[row]![col]!.ch !== " ";
/** Bits in the top dot row of a cell: dots (0,0) and (1,0). */
const topDot = (ch: string) => ch !== " " && ((ch.charCodeAt(0) - 0x2800) & 0x09) !== 0;

describe("plotChart", () => {
  test("a one-sample spike survives downsampling 10,000 samples into 60 cells", () => {
    const x = range(10_000);
    const y = x.map((i) => (i === 6_543 ? 190 : 140));
    const r = plotted(plotChart({ x, y }, { columns: 60 + GUTTER, rows: 4, kind: "line", xRange: [0, 9_999], formatY: fmt }));
    expect(r.yMax).toBe(190);
    expect(r.gutter[0]).toBe("     190 ");
    const col = Math.round((6_543 / 9_999) * 119) >> 1;
    expect(topDot(r.cells[0]![col]!.ch)).toBe(true);
    // Everything else is on the bottom row.
    expect(r.cells[0]!.filter((c) => c.ch !== " ")).toHaveLength(1);
  });

  test("a flat series is a midline", () => {
    const x = range(100);
    const r = plotted(plotChart({ x, y: x.map(() => 90) }, { columns: 20, rows: 4, kind: "line", xRange: [0, 99], formatY: fmt }));
    // Dot row 8 of 16 = the top of cell row 2.
    expect(r.cells[2]!.every((c) => topDot(c.ch))).toBe(true);
    expect(r.cells[0]!.every((c) => c.ch === " ")).toBe(true);
  });

  test("too small: fewer than 2 rows, or under gutter + 4 columns", () => {
    const s = { x: [0, 1], y: [1, 2] };
    const o = { kind: "line" as const, xRange: [0, 1] as const, formatY: fmt };
    expect(plotChart(s, { ...o, columns: 8, rows: 4 })).toEqual({ fits: false });
    expect(plotChart(s, { ...o, columns: 40, rows: 1 })).toEqual({ fits: false });
    expect(plotChart(s, { ...o, columns: GUTTER + 4, rows: 2 }).fits).toBe(true);
  });

  test("output is exactly the size given", () => {
    const x = range(50);
    const r = plotted(plotChart({ x, y: x }, { columns: 33, rows: 5, kind: "area", xRange: [0, 49], formatY: fmt }));
    expect(r.cells).toHaveLength(5);
    for (let i = 0; i < 5; i++) expect(r.gutter[i]!.length + r.cells[i]!.length).toBe(33);
  });

  test("an area chart fills below the line", () => {
    const x = range(40);
    const r = plotted(plotChart({ x, y: x }, { columns: 20 + GUTTER, rows: 3, kind: "area", xRange: [0, 39], formatY: fmt }));
    const last = r.cells[0]!.length - 1;
    for (let row = 0; row < 3; row++) expect(r.cells[row]![last]!.ch).toBe("⣿");
    expect(rowText(r.cells[2]!).trim().length).toBe(20);
  });
});

describe("gaps", () => {
  test("a 30 s null stretch in watts stays blank, with the chart drawn either side", () => {
    const x = range(300);
    const y = x.map((t) => (t >= 135 && t < 165 ? null : 200 + (t % 7)));
    const r = plotted(plotChart({ x, y }, { columns: 30 + GUTTER, rows: 2, kind: "line", xRange: [0, 299], formatY: fmt }));
    // Columns covering t=140..160 have no dots at all.
    const blank = (c: number) => !inked(r, 0, c) && !inked(r, 1, c);
    expect(blank(Math.floor((145 / 299) * 59) >> 1)).toBe(true);
    expect(blank(Math.floor((155 / 299) * 59) >> 1)).toBe(true);
    expect(blank(2)).toBe(false);
    expect(blank(27)).toBe(false);
  });

  test("breakAfter stops the line joining across a pause", () => {
    const r = plotted(
      plotChart(
        { x: [0, 100], y: [0, 10], breakAfter: [1, 0] },
        { columns: 20 + GUTTER, rows: 2, kind: "line", xRange: [0, 100], formatY: fmt },
      ),
    );
    const dots = r.cells.flat().filter((c) => c.ch !== " ");
    expect(dots).toHaveLength(2);
  });

  test("an all-null series is empty", () => {
    expect(plotChart({ x: [0, 1, 2], y: [null, null, null] }, { columns: 30, rows: 3, kind: "line", xRange: [0, 2], formatY: fmt })).toEqual({
      fits: true,
      empty: true,
    });
  });
});

describe("axis labels", () => {
  test("gutter shows max on top and min on the bottom, right-aligned", () => {
    const x = range(10);
    const y = x.map((i) => 112 + (i * (486 - 112)) / 9);
    const r = plotted(plotChart({ x, y }, { columns: 40, rows: 4, kind: "area", xRange: [0, 9], formatY: (v) => `${Math.round(v)} m` }));
    expect(r.gutter).toEqual(["   486 m ", "         ", "         ", "   112 m "]);
  });

  test("ticks for 0–84 km at 40 columns don't overlap or run off the edge", () => {
    const ticks = xTicks([0, 84], 40, (v) => String(v));
    expect(ticks.length).toBeGreaterThan(2);
    for (let i = 1; i < ticks.length; i++) expect(ticks[i]!.col).toBeGreaterThanOrEqual(ticks[i - 1]!.col + ticks[i - 1]!.label.length + 1);
    const last = ticks[ticks.length - 1]!;
    expect(last.col + last.label.length).toBeLessThanOrEqual(40);
    expect(axisRow(ticks, 40)).toHaveLength(40);
  });

  test("a 2-hour time axis gets 0:30 and 1:00 ticks", () => {
    const hm = (s: number) => `${Math.floor(s / 3600)}:${String(Math.floor((s % 3600) / 60)).padStart(2, "0")}`;
    const labels = xTicks([0, 7200], 40, hm, TIME_STEPS).map((t) => t.label);
    expect(labels).toEqual(expect.arrayContaining(["0:30", "1:00"]));
  });

  test("the axis row marks the cursor", () => {
    expect(axisRow([{ col: 0, label: "0" }], 5, 3)).toBe("0  ▲ ");
    // Never over a label: the view shows the cursor there as an inverse character.
    expect(axisRow([{ col: 0, label: "10" }], 5, 1)).toBe("10   ");
  });
});

describe("plotChart with several series", () => {
  const x = range(100);
  const opts = { columns: 40 + GUTTER, rows: 4, kind: "line" as const, xRange: [0, 99] as const, formatY: fmt };

  test("they share one y range", () => {
    const r = plotted(plotChart([{ x, y: x.map(() => 10), color: "#a" }, { x, y: x.map(() => 50), color: "#b" }], opts));
    expect([r.yMin, r.yMax]).toEqual([10, 50]);
    // 50 on the top row, 10 on the bottom
    expect(r.cells[0]!.every((c) => c.color === "#b")).toBe(true);
    expect(r.cells[3]!.every((c) => c.color === "#a")).toBe(true);
  });

  test("later series win the cells they share", () => {
    const r = plotted(plotChart([{ x, y: x.map(() => 20), color: "#a" }, { x, y: x.map(() => 20), color: "#b" }], opts));
    const inkedCells = r.cells.flat().filter((c) => c.ch !== " ");
    expect(inkedCells.length).toBeGreaterThan(0);
    expect(inkedCells.every((c) => c.color === "#b")).toBe(true);
  });

  test("a single series in an array draws the same as on its own", () => {
    const s = { x, y: x.map((i) => Math.sin(i / 10) * 50) };
    expect(plotChart([s], { ...opts, color: "#c" })).toEqual(plotChart(s, { ...opts, color: "#c" }));
  });

  test("each series may have its own kind", () => {
    const r = plotted(plotChart([{ x, y: x.map(() => 0), kind: "area" }, { x, y: x.map(() => 100) }], opts));
    expect(r.yMin).toBe(0);
  });
});

describe("zero line", () => {
  const x = [0, 99];
  const opts = { columns: 40 + GUTTER, rows: 4, kind: "line" as const, xRange: [0, 99] as const, formatY: fmt, zeroLine: true };
  const zeroRow = (r: ReturnType<typeof plotted>) => r.cells.findIndex((row) => row.every((c) => c.color === ZERO_LINE_COLOR || c.ch !== " ") && row.some((c) => c.color === ZERO_LINE_COLOR));

  test("drawn when the range crosses zero (−20 to +10)", () => {
    const r = plotted(plotChart({ x, y: [-20, 10] }, opts));
    const row = zeroRow(r);
    expect(row).toBeGreaterThanOrEqual(0);
    expect(r.cells[row]!.filter((c) => c.color === ZERO_LINE_COLOR).length).toBeGreaterThan(30);
  });

  test("not drawn when it doesn't (5 to 40)", () => {
    const r = plotted(plotChart({ x, y: [5, 40] }, opts));
    expect(r.cells.flat().some((c) => c.color === ZERO_LINE_COLOR)).toBe(false);
  });
});

describe("minYSpan", () => {
  const x = Array.from({ length: 50 }, (_, i) => i);
  const o = { columns: 30, rows: 4, kind: "area" as const, xRange: [0, 49] as const, formatY: (v: number) => `${v}`, gutter: 5 };

  test("a flat series gets its top raised, and sits low", () => {
    const r = plotted(plotChart({ x, y: x.map((i) => (i % 2) * 3) }, { ...o, minYSpan: 10 }));
    expect(r.yMin).toBe(0);
    expect(r.yMax).toBe(10);
    expect(r.gutter[0]).toContain("10");
    expect(rowText(r.cells[0]!).trim()).toBe("");
  });

  test("a series wider than the span is left alone", () => {
    const r = plotted(plotChart({ x, y: x.map((i) => i) }, { ...o, minYSpan: 10 }));
    expect([r.yMin, r.yMax]).toEqual([0, 49]);
  });
});
