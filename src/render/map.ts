/**
 * A ride's route on a braille canvas, without basemap tiles: where the route
 * comes from, Web Mercator projection, fitting and the zoom/pan viewport,
 * line drawing, metric colouring and the start/finish markers.
 * Pure: no React or Ink.
 */
import polyline from "@mapbox/polyline";
import { BrailleCanvas, type Cell } from "./braille.js";
import { MARKER_COLORS, ROUTE_GRADIENT } from "./palette.js";

// ── Route source and projection ─────────────────────────────────────────

export interface BBox {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export interface Route {
  /** Projected unit coordinates as x,y pairs, one slot per point; NaN where the point is invalid. */
  points: Float64Array;
  /** Number of point slots (for a stream route, the number of samples). */
  length: number;
  /** True when drawn from the `latlng` stream, so `points` slot i is stream sample i. */
  matched: boolean;
  bbox: BBox;
  /** First and last valid point indices. */
  first: number;
  last: number;
}

/** Web Mercator's latitude limit, so the poles don't project to infinity. */
const MAX_LAT = 85.05112878;

/** A `latlng` sample with finite coordinates in range; shared by the route map and GPX export. */
export const validLatLng = (p: unknown): p is [number, number] =>
  Array.isArray(p) &&
  typeof p[0] === "number" &&
  typeof p[1] === "number" &&
  Number.isFinite(p[0]) &&
  Number.isFinite(p[1]) &&
  p[0] >= -90 &&
  p[0] <= 90 &&
  p[1] >= -180 &&
  p[1] <= 180;

/** Web Mercator to unit coordinates: x and y in [0, 1], north is smaller y. */
export function mercator(lat: number, lon: number): [number, number] {
  const phi = (Math.max(-MAX_LAT, Math.min(MAX_LAT, lat)) * Math.PI) / 180;
  const x = (lon + 180) / 360;
  const y = (1 - Math.log(Math.tan(phi) + 1 / Math.cos(phi)) / Math.PI) / 2;
  return [x, y];
}

/** Project a list of [lat, lng] points; null when fewer than 2 are valid. */
function project(latlng: readonly unknown[], matched: boolean): Route | null {
  const n = latlng.length;
  const points = new Float64Array(n * 2);
  const bbox: BBox = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  let first = -1;
  let last = -1;
  let valid = 0;
  for (let i = 0; i < n; i++) {
    const p = latlng[i];
    if (!validLatLng(p)) {
      points[i * 2] = NaN;
      points[i * 2 + 1] = NaN;
      continue;
    }
    const [x, y] = mercator(p[0], p[1]);
    points[i * 2] = x;
    points[i * 2 + 1] = y;
    if (x < bbox.minX) bbox.minX = x;
    if (x > bbox.maxX) bbox.maxX = x;
    if (y < bbox.minY) bbox.minY = y;
    if (y > bbox.maxY) bbox.maxY = y;
    if (first < 0) first = i;
    last = i;
    valid++;
  }
  return valid >= 2 ? { points, length: n, matched, bbox, first, last } : null;
}

function decode(encoded: string | null | undefined): [number, number][] {
  if (!encoded) return [];
  try {
    return polyline.decode(encoded, 5);
  } catch {
    return [];
  }
}

/**
 * The route from the first source with at least two valid points: the
 * `latlng` stream (matched to samples), the detail's polyline, then the
 * summary polyline. Null when no source has a route.
 */
export function routeFor(src: {
  latlng?: readonly unknown[] | null;
  detailPolyline?: string | null;
  summaryPolyline?: string | null;
}): Route | null {
  if (src.latlng) {
    const r = project(src.latlng, true);
    if (r) return r;
  }
  return project(decode(src.detailPolyline), false) ?? project(decode(src.summaryPolyline), false);
}

/** Projected coordinates of point i, or null when it's invalid or out of range. */
export function pointAt(route: Route, i: number): [number, number] | null {
  if (!Number.isInteger(i) || i < 0 || i >= route.length) return null;
  const x = route.points[i * 2]!;
  const y = route.points[i * 2 + 1]!;
  return Number.isNaN(x) || Number.isNaN(y) ? null : [x, y];
}

// ── Viewport ────────────────────────────────────────────────────────────

export const ZOOM_MIN = 1;
export const ZOOM_MAX = 64;

export interface Viewport {
  /** 1, 2, 4 … 64. */
  zoom: number;
  /** View centre in projected unit coordinates. */
  centre: readonly [number, number];
}

export interface Size {
  columns: number;
  rows: number;
}

export type PanDirection = "west" | "east" | "north" | "south";

/** 1×, centred on the route. */
export const fitted = (route: Route): Viewport => ({
  zoom: 1,
  centre: [(route.bbox.minX + route.bbox.maxX) / 2, (route.bbox.minY + route.bbox.maxY) / 2],
});

export const reset = fitted;

interface Transform {
  dotW: number;
  dotH: number;
  /** Dots per projected unit. */
  scale: number;
  cx: number;
  cy: number;
}

/**
 * The 1× scale fits the bounding box in the canvas's dots less a 1-dot
 * margin, the same horizontally and vertically. A dot d covers [d, d + 1),
 * so the fitted box is shrunk by a hair to keep its far edge off the margin.
 */
function transformFor(route: Route, viewport: Viewport | null, size: Size): Transform {
  const dotW = Math.max(0, Math.floor(size.columns)) * 2;
  const dotH = Math.max(0, Math.floor(size.rows)) * 4;
  const bw = route.bbox.maxX - route.bbox.minX;
  const bh = route.bbox.maxY - route.bbox.minY;
  const fit = Math.min(bw > 0 ? (dotW - 2) / bw : Infinity, bh > 0 ? (dotH - 2) / bh : Infinity);
  const s0 = Number.isFinite(fit) && fit > 0 ? fit * (1 - 1e-9) : 1;
  const v = viewport ?? fitted(route);
  return { dotW, dotH, scale: s0 * v.zoom, cx: v.centre[0], cy: v.centre[1] };
}

const toDot = (t: Transform, x: number, y: number): [number, number] => [
  (x - t.cx) * t.scale + t.dotW / 2,
  (y - t.cy) * t.scale + t.dotH / 2,
];

/** Half the view's width and height, in projected units. */
function halfView(route: Route, viewport: Viewport, size: Size): [number, number] {
  const t = transformFor(route, viewport, size);
  return [t.dotW / 2 / t.scale, t.dotH / 2 / t.scale];
}

/** Keep the centre within the bounding box grown by half the view, so the view always overlaps the route. */
export function clamp(viewport: Viewport, route: Route, size: Size): Viewport {
  const [hw, hh] = halfView(route, viewport, size);
  const { minX, minY, maxX, maxY } = route.bbox;
  const x = Math.min(maxX + hw, Math.max(minX - hw, viewport.centre[0]));
  const y = Math.min(maxY + hh, Math.max(minY - hh, viewport.centre[1]));
  return x === viewport.centre[0] && y === viewport.centre[1] ? viewport : { ...viewport, centre: [x, y] };
}

export const zoomIn = (v: Viewport): Viewport => (v.zoom >= ZOOM_MAX ? v : { ...v, zoom: v.zoom * 2 });
export const zoomOut = (v: Viewport): Viewport => (v.zoom <= ZOOM_MIN ? v : { ...v, zoom: v.zoom / 2 });

/** Move the centre a quarter of the view, clamped to the route. */
export function pan(v: Viewport, dir: PanDirection, route: Route, size: Size): Viewport {
  const [hw, hh] = halfView(route, v, size);
  const [x, y] = v.centre;
  const centre: [number, number] =
    dir === "west" ? [x - hw / 2, y] : dir === "east" ? [x + hw / 2, y] : dir === "north" ? [x, y - hh / 2] : [x, y + hh / 2];
  return clamp({ ...v, centre }, route, size);
}

/** Whether a projected point falls inside the canvas at this view. */
export function contains(v: Viewport | null, route: Route, size: Size, pt: readonly [number, number]): boolean {
  const t = transformFor(route, v, size);
  const [dx, dy] = toDot(t, pt[0], pt[1]);
  return dx >= 0 && dy >= 0 && dx < t.dotW && dy < t.dotH;
}

/** Metres per projected unit at the equator (Earth's circumference). */
const EQUATOR_M = 40_075_017;

/** The least route shown on each side of a framed segment. */
export const MIN_PAD_M = 500;

/** Latitude, in radians, of a projected y. */
const latOf = (y: number): number => Math.atan(Math.sinh(Math.PI * (1 - 2 * y)));

/**
 * A view of points `from..to` with context around them: their bounding box
 * padded on every side by its larger dimension, and at least `MIN_PAD_M`,
 * fitted to `size`. Falls back to the fitted route when the padded box is
 * larger than the route, or the range has no valid point.
 */
export function framing(route: Route, from: number, to: number, size: Size): Viewport {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (let i = Math.max(0, from); i <= Math.min(to, route.length - 1); i++) {
    const p = pointAt(route, i);
    if (!p) continue;
    if (p[0] < minX) minX = p[0];
    if (p[0] > maxX) maxX = p[0];
    if (p[1] < minY) minY = p[1];
    if (p[1] > maxY) maxY = p[1];
  }
  if (minX === Infinity) return fitted(route);
  const cy = (minY + maxY) / 2;
  const minPad = MIN_PAD_M / (EQUATOR_M * Math.cos(latOf(cy)));
  const pad = Math.max(maxX - minX, maxY - minY, minPad);
  const box: BBox = { minX: minX - pad, minY: minY - pad, maxX: maxX + pad, maxY: maxY + pad };
  const fitOf = (b: BBox) => transformFor({ ...route, bbox: b }, null, size).scale;
  const zoom = fitOf(box) / fitOf(route.bbox);
  if (!(zoom > 1) || !Number.isFinite(zoom)) return fitted(route);
  return { zoom, centre: [(box.minX + box.maxX) / 2, cy] };
}

/** Re-centre on a point at the current zoom. */
export const centreOn = (v: Viewport, pt: readonly [number, number], route: Route, size: Size): Viewport =>
  clamp({ ...v, centre: [pt[0], pt[1]] }, route, size);

// ── Colouring ───────────────────────────────────────────────────────────

export type ColourMetric = "speed" | "heartrate" | "power" | "grade";

export const COLOUR_METRICS: readonly ColourMetric[] = ["speed", "heartrate", "power", "grade"];

export interface Colouring {
  metric: ColourMetric;
  /** One value per sample; NaN where missing. */
  values: Float64Array;
  low: number;
  high: number;
  /** Gradient step (0–5) for a value, clamped to the ends. */
  step: (v: number) => number;
}

/** Grade colouring uses a fixed range, so a flat ride doesn't look mountainous. */
export const GRADE_RANGE = [-8, 8] as const;

/** Linear-interpolated quantile of sorted values. */
function quantile(sorted: Float64Array, p: number): number {
  const pos = p * (sorted.length - 1);
  const lo = Math.floor(pos);
  const hi = Math.min(sorted.length - 1, lo + 1);
  return sorted[lo]! + (sorted[hi]! - sorted[lo]!) * (pos - lo);
}

/**
 * Colouring for one metric's per-sample values: the ends are the 5th and 95th
 * percentiles (or ±8 % for grade). Null when the metric has no values.
 */
export function metricColouring(raw: ArrayLike<unknown> | undefined | null, metric: ColourMetric): Colouring | null {
  if (!raw) return null;
  const values = new Float64Array(raw.length);
  let count = 0;
  for (let i = 0; i < raw.length; i++) {
    const v = raw[i];
    if (typeof v === "number" && Number.isFinite(v)) {
      values[i] = v;
      count++;
    } else values[i] = NaN;
  }
  if (count === 0) return null;
  let low: number;
  let high: number;
  if (metric === "grade") [low, high] = GRADE_RANGE;
  else {
    const sorted = values.filter((v) => !Number.isNaN(v)).sort();
    low = quantile(sorted, 0.05);
    high = quantile(sorted, 0.95);
  }
  const steps = ROUTE_GRADIENT.length;
  const step = (v: number) =>
    high <= low ? 0 : Math.min(steps - 1, Math.max(0, Math.floor(((v - low) / (high - low)) * steps)));
  return { metric, values, low, high, step };
}

// ── Drawing ─────────────────────────────────────────────────────────────

export const MARKERS = { start: "▶", finish: "■", loop: "◆", cursor: "●" } as const;

export interface CellPos {
  row: number;
  col: number;
}

export type MapResult =
  | { fits: false }
  | {
      fits: true;
      /** Exactly `rows` rows of `columns` cells, markers included. */
      cells: Cell[][];
      /** The cell of point i at this view, or null when it's invalid or off-view. */
      project: (i: number) => CellPos | null;
    };

/**
 * Draw the route: lines between consecutive valid points, in ride order (so
 * later laps win a shared cell), coloured by the later point's value when
 * `colour` is given and the route is matched to samples, then the start and
 * finish markers.
 */
export interface Highlight {
  /** First and last sample of the highlighted range. */
  from: number;
  to: number;
  color: string;
  /** The rest of the route. */
  dim: string;
}

export function drawRoute(
  route: Route,
  opts: { columns: number; rows: number; viewport: Viewport | null; colour?: Colouring | null; highlight?: Highlight | null },
): MapResult {
  const columns = Math.floor(opts.columns);
  const rows = Math.floor(opts.rows);
  if (columns < 4 || rows < 2) return { fits: false };
  const size = { columns, rows };
  const t = transformFor(route, opts.viewport, size);
  const canvas = new BrailleCanvas(columns, rows);
  const hl = opts.highlight ?? null;
  const colour = route.matched && !hl ? (opts.colour ?? null) : null;
  const pts = route.points;

  const dotOf = (i: number): [number, number] | null => {
    const x = pts[i * 2]!;
    const y = pts[i * 2 + 1]!;
    if (Number.isNaN(x) || Number.isNaN(y)) return null;
    const [dx, dy] = toDot(t, x, y);
    return [Math.floor(dx), Math.floor(dy)];
  };
  const colourAt = (i: number): string | null | undefined => {
    if (!colour) return undefined;
    const v = colour.values[i];
    // A missing value is drawn in the default foreground, over any earlier colour.
    return v === undefined || Number.isNaN(v) ? null : ROUTE_GRADIENT[colour.step(v)];
  };

  /** Lines between consecutive valid points of `from..to`, coloured by `colourOf`. */
  const drawRange = (from: number, to: number, colourOf: (i: number) => string | null | undefined) => {
    let prev: [number, number] | null = null;
    for (let i = from; i <= to; i++) {
      const d = dotOf(i);
      if (!d) {
        prev = null;
        continue;
      }
      if (!prev) canvas.set(d[0], d[1], colourOf(i));
      else {
        // Skip lines wholly off one side of the canvas (cheap at high zoom).
        const off =
          (prev[0] < 0 && d[0] < 0) ||
          (prev[1] < 0 && d[1] < 0) ||
          (prev[0] >= t.dotW && d[0] >= t.dotW) ||
          (prev[1] >= t.dotH && d[1] >= t.dotH);
        if (!off) canvas.line(prev[0], prev[1], d[0], d[1], colourOf(i));
      }
      prev = d;
    }
  };

  // The highlighted range, clamped to the route; drawn last so it wins shared cells.
  const range = hl ? { from: Math.max(0, hl.from), to: Math.min(route.length - 1, hl.to) } : null;
  if (hl && range) {
    drawRange(0, route.length - 1, () => hl.dim);
    drawRange(range.from, range.to, () => hl.color);
  } else drawRange(0, route.length - 1, colourAt);

  const project = (i: number): CellPos | null => {
    if (!Number.isInteger(i) || i < 0 || i >= route.length) return null;
    const d = dotOf(i);
    if (!d || d[0] < 0 || d[1] < 0 || d[0] >= t.dotW || d[1] >= t.dotH) return null;
    return { row: d[1] >> 2, col: d[0] >> 1 };
  };

  const cells = canvas.cells();
  let first = route.first;
  let last = route.last;
  if (range) {
    // The range's first and last valid points, moving inward past invalid ones.
    first = -1;
    last = -1;
    for (let i = range.from; i <= range.to; i++) {
      if (!pointAt(route, i)) continue;
      if (first < 0) first = i;
      last = i;
    }
  }
  const start = first >= 0 ? project(first) : null;
  const finish = last >= 0 ? project(last) : null;
  if (start && finish && start.row === finish.row && start.col === finish.col) {
    cells[start.row]![start.col] = { ch: MARKERS.loop };
  } else {
    if (start) cells[start.row]![start.col] = { ch: MARKERS.start, color: MARKER_COLORS.start };
    if (finish) cells[finish.row]![finish.col] = { ch: MARKERS.finish, color: MARKER_COLORS.finish };
  }
  return { fits: true, cells, project };
}
