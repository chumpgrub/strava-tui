import { describe, expect, test } from "vitest";
import type { StreamSet, StreamType, StreamValues } from "../src/api/types.js";
import { plotChart } from "../src/render/chart.js";
import {
  axisFor,
  buildChartData,
  columnOf,
  cursorEnd,
  moveByColumns,
  readoutAt,
  type ChartData,
} from "../src/screens/RideDetail/chartData.js";

const getter = (s: StreamSet) => <K extends StreamType>(t: K) => s[t] as StreamValues[K] | undefined;
const seq = (n: number, f: (i: number) => number) => Array.from({ length: n }, (_, i) => f(i));

function build(s: StreamSet, indoor = false, units: "metric" | "imperial" = "metric"): ChartData {
  const d = buildChartData(getter(s), { indoor, units });
  if (!d) throw new Error("expected chart data");
  return d;
}

const outdoor: StreamSet = {
  time: seq(3600, (i) => i),
  distance: seq(3600, (i) => i * 7),
  altitude: seq(3600, (i) => 100 + i / 36),
  velocity_smooth: seq(3600, () => 7),
  heartrate: seq(3600, () => 140),
  cadence: seq(3600, () => 88),
  watts: seq(3600, () => 180), // Strava's estimate: not charted outdoors
};

describe("buildChartData", () => {
  test("outdoor ride with estimated watts: elevation, speed, HR and cadence, no power", () => {
    expect(build(outdoor).series.map((s) => s.key)).toEqual(["elevation", "speed", "heartrate", "cadence"]);
  });

  test("indoor ride without altitude: speed, HR, power and cadence", () => {
    const { altitude: _, ...rest } = outdoor;
    expect(build(rest, true).series.map((s) => s.key)).toEqual(["speed", "heartrate", "power", "cadence"]);
  });

  test("series in display units", () => {
    const d = build(outdoor, false, "imperial");
    expect(d.series[1]!.values[0]).toBeCloseTo(15.66, 2); // 7 m/s in mph
    expect(axisFor(d, "distance").range[1]).toBeCloseTo((3599 * 7) / 1609.344, 6);
    expect(axisFor(d, "distance").unit).toBe("mi");
  });

  test("a 20-minute pause breaks the time axis and is blank in the chart", () => {
    const time = [...seq(1800, (i) => i), ...seq(1800, (i) => 3000 + i)];
    const d = build({ time, heartrate: seq(3600, () => 140) });
    const ax = axisFor(d, "time");
    expect(ax.breakAfter![1799]).toBe(1);
    expect(ax.breakAfter!.reduce((a, b) => a + b, 0)).toBe(1);
    const r = plotChart({ x: ax.x, y: d.series[0]!.values, breakAfter: ax.breakAfter }, {
      columns: 69,
      rows: 2,
      kind: "line",
      xRange: ax.range,
      formatY: String,
    });
    if (!r.fits || r.empty) throw new Error("expected a chart");
    // Plot is 60 cells over 0–4799 s: cells for ~1900–2900 s are empty.
    const blank = (c: number) => r.cells.every((row) => row[c]!.ch === " ");
    expect(blank(Math.floor((2400 / 4799) * 60))).toBe(true);
    expect(blank(5)).toBe(false);
    expect(blank(55)).toBe(false);
  });

  test("no distance stream: time only", () => {
    const d = build({ time: seq(600, (i) => i), watts: seq(600, () => 200) }, true);
    expect(d.axes.distance).toBeUndefined();
    expect(axisFor(d, "distance").axis).toBe("time");
  });

  test("distance is made non-decreasing", () => {
    const d = build({ time: [0, 1, 2, 3], distance: [0, 10, 9, 20], heartrate: [1, 2, 3, 4] });
    expect(Array.from(d.distanceM!)).toEqual([0, 10, 10, 20]);
  });

  test("nothing to chart: no time stream, or empty series", () => {
    expect(buildChartData(getter({}), { indoor: false, units: "metric" })).toBeNull();
    expect(buildChartData(getter({ time: [0, 1, 2], distance: [0, 1, 2] }), { indoor: false, units: "metric" })).toBeNull();
  });
});

describe("readout", () => {
  test("values at a sample, in configured units", () => {
    const i = 2530;
    const s: StreamSet = {
      time: seq(3600, (k) => k),
      distance: seq(3600, (k) => (k === i ? 12_400 : k * 4.9)),
      altitude: seq(3600, (k) => (k === i ? 215 : 200)),
      velocity_smooth: seq(3600, () => 28.3 / 3.6),
      heartrate: seq(3600, () => 152),
      cadence: seq(3600, (k) => (k === i ? 88 : 90)),
    };
    const d = build(s);
    expect(readoutAt(d, i, "metric").map((e) => e.value)).toEqual(["12.4 km", "0:42:10", "215 m", "28.3 km/h", "152 bpm", "88 rpm"]);
  });

  test("a missing value is null", () => {
    const d = build({ time: [0, 1, 2], heartrate: [140, null as unknown as number, 150] });
    expect(readoutAt(d, 1, "metric").find((e) => e.label === "Heart rate")!.value).toBeNull();
    expect(readoutAt(d, 1, "metric")[0]!.value).toBeNull(); // no distance
  });
});

describe("cursor", () => {
  const d = build(outdoor);
  const W = 60;

  test("five steps right move five columns", () => {
    const ax = axisFor(d, "distance");
    let i = 0;
    for (let k = 0; k < 5; k++) i = moveByColumns(ax, i, 1, W);
    expect(columnOf(ax, i, W)).toBe(5);
    expect(moveByColumns(ax, i, -10, W)).toBe(0);
  });

  test("stops at the last column", () => {
    const ax = axisFor(d, "distance");
    const end = cursorEnd(d);
    expect(columnOf(ax, end, W)).toBe(W - 1);
    expect(moveByColumns(ax, end, 1, W)).toBe(end);
    expect(columnOf(ax, moveByColumns(ax, end - 200, 10, W), W)).toBe(W - 1);
  });

  test("empty columns are skipped in the direction of travel", () => {
    const time = [...seq(100, (i) => i), ...seq(100, (i) => 1000 + i)];
    const ax = axisFor(build({ time, heartrate: seq(200, () => 140) }), "time");
    const i = moveByColumns(ax, 99, 1, W);
    expect(i).toBe(100);
    expect(moveByColumns(ax, 100, -1, W)).toBeLessThan(100);
  });

  test("the cursor is a sample, so it survives axis toggles and resizes", () => {
    const ax = axisFor(d, "distance");
    let i = 0;
    for (let k = 0; k < 30; k++) i = moveByColumns(ax, i, 1, W);
    const t = axisFor(d, "time");
    // Same sample: the time-axis column is where that sample's time falls.
    expect(columnOf(t, i, W)).toBe(columnOf(ax, i, W));
    expect(columnOf(ax, i, 120)).toBeGreaterThanOrEqual(59);
  });
});
