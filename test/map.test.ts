import polyline from "@mapbox/polyline";
import { describe, expect, test } from "vitest";
import type { Cell } from "../src/render/braille.js";
import {
  type Route,
  type Viewport,
  MARKERS,
  centreOn,
  contains,
  drawRoute,
  fitted,
  mercator,
  metricColouring,
  pan,
  pointAt,
  reset,
  routeFor,
  zoomIn,
  zoomOut,
} from "../src/render/map.js";
import { ROUTE_GRADIENT } from "../src/render/palette.js";

/** A route straight from projected unit points (null for an invalid one). */
function unitRoute(pts: ([number, number] | null)[], matched = true): Route {
  const points = new Float64Array(pts.length * 2);
  let first = -1;
  let last = -1;
  const bbox = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  pts.forEach((p, i) => {
    points[i * 2] = p ? p[0] : NaN;
    points[i * 2 + 1] = p ? p[1] : NaN;
    if (!p) return;
    if (first < 0) first = i;
    last = i;
    bbox.minX = Math.min(bbox.minX, p[0]);
    bbox.maxX = Math.max(bbox.maxX, p[0]);
    bbox.minY = Math.min(bbox.minY, p[1]);
    bbox.maxY = Math.max(bbox.maxY, p[1]);
  });
  return { points, length: pts.length, matched, bbox, first, last };
}

/** Points along straight lines between corners, `n` per leg. */
function path(corners: [number, number][], n = 50): [number, number][] {
  const out: [number, number][] = [];
  for (let k = 0; k + 1 < corners.length; k++) {
    const [a, b] = [corners[k]!, corners[k + 1]!];
    for (let i = 0; i < n; i++) out.push([a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n]);
  }
  out.push(corners[corners.length - 1]!);
  return out;
}

const DOT_BITS = [
  [0x01, 0x08],
  [0x02, 0x10],
  [0x04, 0x20],
  [0x40, 0x80],
];

/** Every braille dot set in the cells, as [x, y] dot coordinates. */
function dots(cells: Cell[][]): [number, number][] {
  const out: [number, number][] = [];
  cells.forEach((row, r) =>
    row.forEach((cell, c) => {
      const code = cell.ch.charCodeAt(0) - 0x2800;
      if (code <= 0 || code > 0xff) return;
      for (let dy = 0; dy < 4; dy++) for (let dx = 0; dx < 2; dx++) if (code & DOT_BITS[dy]![dx]!) out.push([c * 2 + dx, r * 4 + dy]);
    }),
  );
  return out;
}

const range = (vs: number[]) => [Math.min(...vs), Math.max(...vs)];
const drawn = (r: ReturnType<typeof drawRoute>) => {
  if (!r.fits) throw new Error("expected the map to fit");
  return r;
};
const text = (cells: Cell[][]) => cells.map((row) => row.map((c) => c.ch).join(""));

// Ten points heading north-east from central London.
const london = Array.from({ length: 10 }, (_, i) => [51.5 + i * 0.001, -0.12 + i * 0.001] as [number, number]);

describe("route source", () => {
  test("the stream is preferred and matched to samples", () => {
    const r = routeFor({ latlng: london, detailPolyline: polyline.encode([[40, 0], [41, 1]]), summaryPolyline: polyline.encode([[30, 0], [31, 1]]) });
    expect(r?.matched).toBe(true);
    expect(r?.length).toBe(10);
    expect(pointAt(r!, 0)).toEqual(mercator(51.5, -0.12));
  });

  test("the detail polyline, then the summary polyline, when there's no stream", () => {
    const detail = polyline.encode([[40, 0], [41, 1]]);
    const summary = polyline.encode([[30, 0], [31, 1], [32, 2]]);
    expect(routeFor({ detailPolyline: detail, summaryPolyline: summary })?.length).toBe(2);
    const r = routeFor({ latlng: undefined, detailPolyline: null, summaryPolyline: summary });
    expect(r?.matched).toBe(false);
    expect(r?.length).toBe(3);
    expect(pointAt(r!, 0)![0]).toBeCloseTo(mercator(30, 0)[0], 9);
  });

  test("an invalid [0, 200] point keeps its slot but isn't a point, and breaks the line", () => {
    const latlng = [...london.slice(0, 5), [0, 200], ...london.slice(5)];
    const r = routeFor({ latlng })!;
    expect(r.length).toBe(11);
    expect(pointAt(r, 5)).toBeNull();
    expect(pointAt(r, 4)).not.toBeNull();
    // Two separate points (no line between them) leave a gap.
    const gap = unitRoute([[0, 0], null, [1, 0]]);
    const out = drawn(drawRoute(gap, { columns: 20, rows: 2, viewport: null }));
    const xs = dots(out.cells).map((d) => d[0]);
    expect(xs.filter((x) => x > 4 && x < 34)).toEqual([]);
  });

  test("a stream with fewer than two valid points falls back to the polyline", () => {
    const summary = polyline.encode([[30, 0], [31, 1]]);
    expect(routeFor({ latlng: [[0, 200], [51, 0]], summaryPolyline: summary })?.matched).toBe(false);
  });

  test("no stream and empty polylines: no route", () => {
    expect(routeFor({ latlng: undefined, detailPolyline: "", summaryPolyline: null })).toBeNull();
    expect(routeFor({ summaryPolyline: "abc~def" })).toBeNull();
  });
});

describe("projection", () => {
  test("0°, 0° is the middle; north is smaller y; east is larger x", () => {
    const [x, y] = mercator(0, 0);
    expect(x).toBeCloseTo(0.5, 12);
    expect(y).toBeCloseTo(0.5, 12);
    expect(mercator(51, 0)[1]).toBeLessThan(0.5);
    expect(mercator(-33, 0)[1]).toBeGreaterThan(0.5);
    expect(mercator(0, 90)[0]).toBeCloseTo(0.75, 12);
    expect(Number.isFinite(mercator(90, 0)[1])).toBe(true);
  });

  test("the bounding box covers the valid points", () => {
    const r = routeFor({ latlng: london })!;
    const [x0, y0] = mercator(51.5, -0.12);
    const [x1, y1] = mercator(51.509, -0.111);
    expect(r.bbox.minX).toBeCloseTo(x0, 12);
    expect(r.bbox.maxX).toBeCloseTo(x1, 12);
    expect(r.bbox.maxY).toBeCloseTo(y0, 12);
    expect(r.bbox.minY).toBeCloseTo(y1, 12);
  });
});

describe("viewport", () => {
  const route = unitRoute(path([[0, 0], [2, 0], [2, 1], [0, 1]]));
  const size = { columns: 40, rows: 10 };

  test("fitted is 1× at the middle of the route, and reset returns there", () => {
    expect(fitted(route)).toEqual({ zoom: 1, centre: [1, 0.5] });
    expect(reset(route)).toEqual(fitted(route));
  });

  test("zoom keeps the centre and halves the view", () => {
    const v: Viewport = { zoom: 2, centre: [0.7, 0.3] };
    const z = zoomIn(v);
    expect(z).toEqual({ zoom: 4, centre: [0.7, 0.3] });
    expect(zoomOut(z)).toEqual(v);
    // Fitted is 38 dots a unit, so the half-view is 40 / 76 units wide at 2× and 40 / 152 at 4×.
    const near: [number, number] = [0.7 + 0.4, 0.3];
    expect(contains(v, route, size, near)).toBe(true);
    expect(contains(z, route, size, near)).toBe(false);
  });

  test("zoom stops at 64× and 1×", () => {
    const max: Viewport = { zoom: 64, centre: [1, 0.5] };
    expect(zoomIn(max)).toBe(max);
    const min = fitted(route);
    expect(zoomOut(min)).toBe(min);
  });

  test("panning east stops once the view's west edge reaches the route's east edge", () => {
    let v: Viewport = { zoom: 4, centre: [1, 0.5] };
    const xs: number[] = [];
    for (let i = 0; i < 40; i++) {
      v = pan(v, "east", route, size);
      xs.push(v.centre[0]);
    }
    expect(xs[0]).toBeGreaterThan(1);
    expect(xs[39]).toBe(xs[38]);
    expect(contains(v, route, size, [2, 0.5])).toBe(true);
    expect(contains(v, route, size, [1.9, 0.5])).toBe(false);
  });

  test("pan moves a quarter of the view; centreOn moves to a point at the same zoom", () => {
    const v: Viewport = { zoom: 4, centre: [1, 0.5] };
    const n = pan(v, "north", route, size);
    // 4×: the view is a quarter of the fitted 40 / 38 units ≈ 0.263 tall, so a quarter of it is ≈ 0.066.
    expect(v.centre[1] - n.centre[1]).toBeCloseTo(40 / (38 / 1) / 4 / 4, 3);
    expect(pan(v, "west", route, size).centre[0]).toBeLessThan(1);
    expect(pan(v, "south", route, size).centre[1]).toBeGreaterThan(0.5);
    expect(centreOn(v, [0.2, 0.8], route, size)).toEqual({ zoom: 4, centre: [0.2, 0.8] });
  });
});

describe("drawing", () => {
  test("a 2:1 box on a 40×10 canvas spans 76×38 dots, centred", () => {
    // Start and finish near the middle, so the corners are plain braille.
    const route = unitRoute(path([[1, 0.5], [0, 0], [2, 0], [2, 1], [0, 1], [0, 0.4], [0.9, 0.5]]));
    const out = drawn(drawRoute(route, { columns: 40, rows: 10, viewport: null }));
    expect(out.cells).toHaveLength(10);
    for (const row of out.cells) expect(row).toHaveLength(40);
    const d = dots(out.cells);
    expect(range(d.map((p) => p[0]))).toEqual([2, 77]);
    expect(range(d.map((p) => p[1]))).toEqual([1, 38]);
  });

  test("a route due north on an 80×10 canvas is a vertical line in the middle columns", () => {
    const north = Array.from({ length: 100 }, (_, i) => [51 + (i * 0.09) / 99, 0] as [number, number]);
    const out = drawn(drawRoute(routeFor({ latlng: north })!, { columns: 80, rows: 10, viewport: null }));
    const d = dots(out.cells);
    expect(new Set(d.map((p) => p[0] >> 1))).toEqual(new Set([40]));
    // The end rows hold the markers; the line runs between them.
    expect(range(d.map((p) => p[1]))[1]).toBeGreaterThanOrEqual(32);
    expect(text(out.cells)[0]).toContain(MARKERS.finish);
    expect(text(out.cells)[9]).toContain(MARKERS.start);
  });

  test("an 8× zoom clips without error", () => {
    const route = unitRoute(path([[0, 0], [2, 0], [2, 1], [0, 1]], 500));
    const out = drawn(drawRoute(route, { columns: 40, rows: 10, viewport: { zoom: 8, centre: [2, 0.5] } }));
    expect(out.cells).toHaveLength(10);
    for (const row of out.cells) expect(row).toHaveLength(40);
    expect(dots(out.cells).length).toBeGreaterThan(0);
    expect(out.project(0)).toBeNull();
    expect(out.project(750)).not.toBeNull(); // (2, 0.5), the centre
  });

  test("a zero-extent route is one dot in the middle", () => {
    const route = unitRoute([[0.5, 0.5], [0.5, 0.5], [0.5, 0.5]]);
    const out = drawn(drawRoute(route, { columns: 10, rows: 4, viewport: null }));
    // Start and finish share the one cell.
    expect(out.project(1)).toEqual({ row: 2, col: 5 });
    expect(text(out.cells)[2]![5]).toBe(MARKERS.loop);
  });

  test("too small: under 4 columns or 2 rows", () => {
    const route = unitRoute([[0, 0], [1, 1]]);
    expect(drawRoute(route, { columns: 3, rows: 10, viewport: null }).fits).toBe(false);
    expect(drawRoute(route, { columns: 10, rows: 1, viewport: null }).fits).toBe(false);
    expect(drawRoute(route, { columns: 4, rows: 2, viewport: null }).fits).toBe(true);
  });
});

describe("colouring", () => {
  // 101 values whose 5th and 95th percentiles are 112 and 171.
  const hr = Array.from({ length: 101 }, (_, i) =>
    i < 5 ? 100 : i === 5 ? 112 : i < 95 ? 112 + ((i - 5) * 59) / 90 : i === 95 ? 171 : 190,
  );

  test("heart rate: 5th to 95th percentile, clamped to the end steps", () => {
    const c = metricColouring(hr, "heartrate")!;
    expect(c.low).toBeCloseTo(112, 9);
    expect(c.high).toBeCloseTo(171, 9);
    expect(c.step(100)).toBe(0);
    expect(c.step(112)).toBe(0);
    expect(c.step(141.5)).toBe(3);
    expect(c.step(171)).toBe(5);
    expect(c.step(190)).toBe(5);
  });

  test("grade uses a fixed ±8 % range", () => {
    const c = metricColouring([0, 0.5, 1, 1.5], "grade")!;
    expect([c.low, c.high]).toEqual([-8, 8]);
    expect(c.step(-12)).toBe(0);
    expect(c.step(0)).toBe(3);
    expect(c.step(9)).toBe(5);
  });

  test("a metric with no values is unavailable", () => {
    expect(metricColouring(undefined, "power")).toBeNull();
    expect(metricColouring([null, null], "power")).toBeNull();
    expect(metricColouring([], "speed")).toBeNull();
  });

  test("a 5-minute heart-rate gap is drawn in the default foreground", () => {
    const route = unitRoute(path([[0, 0], [1, 0]], 599));
    const values = Array.from({ length: 600 }, (_, i) => (i >= 200 && i < 500 ? null : 140 + (i % 20)));
    const out = drawn(drawRoute(route, { columns: 60, rows: 4, viewport: null, colour: metricColouring(values, "heartrate") }));
    const at = (i: number) => {
      const p = out.project(i)!;
      return out.cells[p.row]![p.col]!;
    };
    expect(at(100).color).toBeDefined();
    expect(ROUTE_GRADIENT).toContain(at(100).color);
    expect(at(350).color).toBeUndefined();
    expect(at(550).color).toBeDefined();
  });

  test("where laps overlap, the later lap's colour wins", () => {
    const out_ = path([[0, 0], [1, 0]], 99);
    const route = unitRoute([...out_, ...out_.slice().reverse()]);
    const values = [...out_.map(() => 100), ...out_.map(() => 200)];
    const out = drawn(drawRoute(route, { columns: 40, rows: 4, viewport: null, colour: metricColouring(values, "power") }));
    const p = out.project(50)!;
    expect(out.cells[p.row]![p.col]!.color).toBe(ROUTE_GRADIENT[5]);
  });

  test("a polyline route is never coloured", () => {
    const route = unitRoute(path([[0, 0], [1, 0.3]]), false);
    const values = route.points.map(() => 150);
    const out = drawn(drawRoute(route, { columns: 40, rows: 4, viewport: null, colour: metricColouring(values, "heartrate") }));
    const coloured = out.cells.flat().filter((c) => c.color !== undefined && c.ch !== MARKERS.start && c.ch !== MARKERS.finish);
    expect(coloured).toEqual([]);
  });
});

describe("markers", () => {
  test("out and back to another town: ▶ at the first point, ■ at the last", () => {
    const route = unitRoute([null, ...path([[0, 0], [1, 0.5]]), null]);
    const out = drawn(drawRoute(route, { columns: 40, rows: 10, viewport: null }));
    const s = out.project(1)!;
    const f = out.project(51)!;
    expect(out.cells[s.row]![s.col]!.ch).toBe(MARKERS.start);
    expect(out.cells[f.row]![f.col]!.ch).toBe(MARKERS.finish);
    expect(text(out.cells).join("")).not.toContain(MARKERS.loop);
  });

  test("a loop ride from the same house: one ◆", () => {
    const route = unitRoute(path([[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]]));
    const out = drawn(drawRoute(route, { columns: 40, rows: 10, viewport: null }));
    const all = text(out.cells).join("");
    expect(all.split(MARKERS.loop)).toHaveLength(2);
    expect(all).not.toContain(MARKERS.start);
    expect(all).not.toContain(MARKERS.finish);
  });

  test("markers off the view aren't drawn", () => {
    const route = unitRoute(path([[0, 0], [2, 0]], 200));
    const out = drawn(drawRoute(route, { columns: 40, rows: 10, viewport: { zoom: 8, centre: [1, 0] } }));
    const all = text(out.cells).join("");
    expect(all).not.toContain(MARKERS.start);
    expect(all).not.toContain(MARKERS.finish);
    expect(dots(out.cells).length).toBeGreaterThan(0);
  });
});
