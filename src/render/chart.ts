/**
 * Line and area charts on a braille canvas: a series is fitted to the canvas
 * width (every sample is drawn, so spikes survive), with gaps left blank.
 * Pure: no React or Ink.
 */
import { BrailleCanvas, type Cell } from "./braille.js";

/** Width of the y-axis label gutter, shared by every chart so x positions line up. */
export const GUTTER = 9;

export interface Series {
  /** Non-decreasing x values, one per sample. */
  x: ArrayLike<number>;
  y: ArrayLike<number | null | undefined>;
  /** `breakAfter[i]` set: don't join sample i to i + 1 (a pause). */
  breakAfter?: ArrayLike<number>;
  /** This series' colour and kind, overriding the chart's (for several series on one chart). */
  color?: string;
  kind?: "line" | "area";
}

export interface ChartOptions {
  /** Total width in cells, including the gutter. */
  columns: number;
  rows: number;
  kind: "line" | "area";
  color?: string;
  xRange: readonly [number, number];
  formatY: (v: number) => string;
  gutter?: number;
  /** Draw a dim line at 0 when the y range crosses it. */
  zeroLine?: boolean;
  /** The least the y range spans: a narrower range has its top raised to `yMin + minYSpan`. */
  minYSpan?: number;
}

export type ChartResult =
  | { fits: false }
  | { fits: true; empty: true }
  | {
      fits: true;
      empty: false;
      /** One label string per row, exactly `gutter` wide. */
      gutter: string[];
      /** Plot cells per row, exactly `columns − gutter` wide. */
      cells: Cell[][];
      yMin: number;
      yMax: number;
    };

const usable = (v: number | null | undefined): v is number => typeof v === "number" && Number.isFinite(v);

/** Map x to a column in [0, n − 1]. */
export function xToColumn(x: number, xRange: readonly [number, number], n: number): number {
  const [x0, x1] = xRange;
  if (n <= 1 || x1 <= x0) return 0;
  return Math.min(n - 1, Math.max(0, Math.round(((x - x0) / (x1 - x0)) * (n - 1))));
}

/**
 * The cell column that x falls in, consistent with how `plotChart` places
 * dots (two per cell), so the cursor and ticks line up with the plot.
 */
export function xToCell(x: number, xRange: readonly [number, number], plotColumns: number): number {
  return xToColumn(x, xRange, plotColumns * 2) >> 1;
}

/** Right-align `s` in `width − 1` characters plus a trailing space, cutting it if too long. */
function gutterLabel(s: string, width: number): string {
  const inner = Math.max(0, width - 1);
  return (s.length > inner ? s.slice(0, inner) : s.padStart(inner)) + (width > 0 ? " " : "");
}

/** Colour of the zero line drawn on charts whose y range crosses zero. */
export const ZERO_LINE_COLOR = "#4b5058";

/**
 * Plot one series, or several sharing one y range on the same canvas, drawn
 * in order (later series win cells they share). With `zeroLine`, a dim
 * horizontal line marks 0 when the range crosses it.
 */
export function plotChart(input: Series | readonly Series[], opts: ChartOptions): ChartResult {
  const gutter = opts.gutter ?? GUTTER;
  const plotColumns = opts.columns - gutter;
  if (opts.rows < 2 || opts.columns < gutter + 4) return { fits: false };
  const list: readonly Series[] = Array.isArray(input) ? input : [input as Series];

  let yMin = Infinity;
  let yMax = -Infinity;
  for (const series of list) {
    const n = Math.min(series.x.length, series.y.length);
    for (let i = 0; i < n; i++) {
      const v = series.y[i];
      if (usable(v) && Number.isFinite(series.x[i]!)) {
        if (v < yMin) yMin = v;
        if (v > yMax) yMax = v;
      }
    }
  }
  if (yMin === Infinity) return { fits: true, empty: true };
  if (opts.minYSpan !== undefined && yMax - yMin < opts.minYSpan) yMax = yMin + opts.minYSpan;

  const canvas = new BrailleCanvas(plotColumns, opts.rows);
  const dotW = canvas.dotWidth;
  const dotH = canvas.dotHeight;
  const dx = (x: number) => xToColumn(x, opts.xRange, dotW);
  const dy = (v: number) => (yMax === yMin ? Math.floor(dotH / 2) : Math.round(((yMax - v) / (yMax - yMin)) * (dotH - 1)));

  if (opts.zeroLine && yMin < 0 && yMax > 0) canvas.line(0, dy(0), dotW - 1, dy(0), ZERO_LINE_COLOR);

  for (const series of list) {
    const color = series.color ?? opts.color;
    const kind = series.kind ?? opts.kind;
    const n = Math.min(series.x.length, series.y.length);
    // Area charts: the highest (smallest y) dot reached in each column, then filled down.
    const top = kind === "area" ? new Int32Array(dotW).fill(dotH) : null;
    const reach = (x: number, y: number) => {
      if (top && x >= 0 && x < dotW && y < top[x]!) top[x] = y;
    };

    let px = -1;
    let py = -1;
    let joined = false;
    for (let i = 0; i < n; i++) {
      const v = series.y[i];
      const xv = series.x[i]!;
      if (!usable(v) || !Number.isFinite(xv)) {
        joined = false;
        continue;
      }
      const x = dx(xv);
      const y = dy(v);
      if (top) {
        if (joined && x !== px) {
          // Interpolate the top edge over the columns between the two samples.
          const step = x > px ? 1 : -1;
          for (let c = px + step; c !== x; c += step) reach(c, Math.round(py + ((y - py) * (c - px)) / (x - px)));
        }
        reach(x, y);
      } else if (joined) canvas.line(px, py, x, y, color);
      else canvas.set(x, y, color);
      px = x;
      py = y;
      joined = !series.breakAfter?.[i];
    }
    if (top) for (let c = 0; c < dotW; c++) if (top[c]! < dotH) canvas.fillDown(c, top[c]!, color);
  }

  const labels = Array.from({ length: opts.rows }, (_, r) =>
    gutterLabel(r === 0 ? opts.formatY(yMax) : r === opts.rows - 1 ? opts.formatY(yMin) : "", gutter),
  );
  return { fits: true, empty: false, gutter: labels, cells: canvas.cells(), yMin, yMax };
}

/** 1, 2 and 5 × 10ⁿ, from 0.01 up to 10⁶. */
export const NICE_STEPS: readonly number[] = (() => {
  const out: number[] = [];
  for (let e = -2; e <= 6; e++) for (const m of [1, 2, 5]) out.push(m * 10 ** e);
  return out;
})();

/** Steps for an elapsed-time axis in seconds: whole minutes and hours. */
export const TIME_STEPS: readonly number[] = [60, 120, 300, 600, 900, 1800, 3600, 7200, 10800, 21600, 43200, 86400];

export interface Tick {
  col: number;
  label: string;
}

/**
 * Evenly spaced tick labels for an x axis `plotColumns` wide: the smallest
 * step from `steps` whose labels leave at least one space between them and
 * don't run past the right edge (a label that would is dropped).
 */
export function xTicks(
  xRange: readonly [number, number],
  plotColumns: number,
  format: (x: number) => string,
  steps: readonly number[] = NICE_STEPS,
): Tick[] {
  const [x0, x1] = xRange;
  if (plotColumns <= 0 || !(x1 > x0)) return plotColumns > 0 ? [{ col: 0, label: format(x0) }].filter((t) => t.label.length <= plotColumns) : [];
  for (const step of steps) {
    if ((x1 - x0) / step > plotColumns) continue;
    const ticks: Tick[] = [];
    let ok = true;
    // Rounding guards against 0.1 + 0.2-style drift in the tick values.
    for (let k = Math.ceil(x0 / step - 1e-9); k * step <= x1 + 1e-9; k++) {
      const x = Number((k * step).toPrecision(12));
      const label = format(x);
      const col = xToCell(x, xRange, plotColumns);
      if (col + label.length > plotColumns) continue;
      const prev = ticks[ticks.length - 1];
      if (prev && col < prev.col + prev.label.length + 1) {
        ok = false;
        break;
      }
      ticks.push({ col, label });
    }
    if (ok) return ticks;
  }
  return [{ col: 0, label: format(x0) }].filter((t) => t.label.length <= plotColumns);
}

/**
 * The x-axis row: tick labels placed at their columns, plus an optional
 * marker (the cursor) as `▲`, only where it wouldn't overwrite a label.
 */
export function axisRow(ticks: readonly Tick[], plotColumns: number, marker?: number): string {
  const chars = Array<string>(Math.max(0, plotColumns)).fill(" ");
  for (const t of ticks) for (let i = 0; i < t.label.length; i++) if (t.col + i < plotColumns) chars[t.col + i] = t.label[i]!;
  if (marker !== undefined && marker >= 0 && marker < plotColumns && chars[marker] === " ") chars[marker] = "▲";
  return chars.join("");
}
