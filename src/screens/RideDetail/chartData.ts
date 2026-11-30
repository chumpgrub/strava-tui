/**
 * Chart axes and series built from a ride's cached streams, plus the cursor
 * arithmetic. Pure: no React or Ink.
 */
import { PAUSE_GAP_S } from "../../analysis/samples.js";
import type { StreamType, StreamValues } from "../../api/types.js";
import type { Units } from "../../config.js";
import { clock, distance, distanceInUnit, distanceUnit, elevation, elevationInUnit, grouped, speed, speedInUnit, speedUnit } from "../../format.js";
import { NICE_STEPS, TIME_STEPS, xToCell } from "../../render/chart.js";
import { SERIES_COLORS } from "../../render/palette.js";

export type Axis = "distance" | "time";
export type SeriesKey = keyof typeof SERIES_COLORS;

export interface ChartSeries {
  key: SeriesKey;
  label: string;
  kind: "line" | "area";
  color: string;
  /** Values in display units, one per sample; null where missing. */
  values: (number | null)[];
  /** Gutter label (whole numbers with the unit). */
  formatAxis: (v: number) => string;
  /** Readout value, from the raw stream value at a sample. */
  formatReadout: (i: number) => string | null;
}

export interface XAxis {
  /** "day": the Fitness screen's date axis (x is day numbers). */
  axis: Axis | "day";
  x: Float64Array;
  breakAfter?: Uint8Array;
  range: readonly [number, number];
  unit: string;
  formatTick: (x: number) => string;
  steps: readonly number[];
}

export interface ChartData {
  length: number;
  time: readonly number[];
  /** Metres, made non-decreasing; undefined without a distance stream. */
  distanceM?: Float64Array;
  series: ChartSeries[];
  axes: { distance?: XAxis; time: XAxis };
}

type StreamGetter = <K extends StreamType>(type: K) => StreamValues[K] | undefined;

const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const hasValues = (vs: readonly (number | null)[]) => vs.some((v) => v !== null);

/** `h:mm` for time-axis ticks. */
export const hm = (s: number) => `${Math.floor(s / 3600)}:${String(Math.floor((s % 3600) / 60)).padStart(2, "0")}`;
/** Up to two decimals, without trailing zeros: 2.5, 10, 0.25. */
const tickNumber = (x: number) => String(Number(x.toFixed(2)));

/**
 * The axes and chartable series for a ride, in display order: elevation,
 * speed, heart rate, power (indoor only) and cadence. Null when nothing can
 * be charted (no time stream, or no usable series).
 */
export function buildChartData(stream: StreamGetter, opts: { indoor: boolean; units: Units }): ChartData | null {
  const time = stream("time");
  if (!time || time.length < 2) return null;
  const n = time.length;
  const { units } = opts;

  const pick = (vs: readonly unknown[] | undefined, f: (v: number) => number): (number | null)[] | undefined => {
    if (!vs) return undefined;
    const out = new Array<number | null>(n);
    for (let i = 0; i < n; i++) {
      const v = vs[i];
      out[i] = finite(v) ? f(v) : null;
    }
    return hasValues(out) ? out : undefined;
  };

  const altitude = stream("altitude");
  const velocity = stream("velocity_smooth");
  const heartrate = stream("heartrate");
  const watts = opts.indoor ? stream("watts") : undefined;
  const cadence = stream("cadence");

  const raw = (vs: readonly unknown[] | undefined, i: number): number | null => (vs && finite(vs[i]) ? (vs[i] as number) : null);
  const series: ChartSeries[] = [];
  const add = (s: Omit<ChartSeries, "values" | "color">, values: (number | null)[] | undefined) => {
    if (values) series.push({ ...s, values, color: SERIES_COLORS[s.key] });
  };

  const elevUnit = units === "imperial" ? "ft" : "m";
  add(
    {
      key: "elevation",
      label: "Elevation",
      kind: "area",
      formatAxis: (v) => `${grouped(v)} ${elevUnit}`,
      formatReadout: (i) => (raw(altitude, i) === null ? null : elevation(raw(altitude, i)!, units)),
    },
    pick(altitude, (v) => elevationInUnit(v, units)),
  );
  add(
    {
      key: "speed",
      label: "Speed",
      kind: "line",
      formatAxis: (v) => `${Math.round(v)} ${speedUnit(units)}`,
      formatReadout: (i) => (raw(velocity, i) === null ? null : speed(raw(velocity, i)!, units)),
    },
    pick(velocity, (v) => speedInUnit(v, units)),
  );
  add(
    {
      key: "heartrate",
      label: "Heart rate",
      kind: "line",
      formatAxis: (v) => `${Math.round(v)} bpm`,
      formatReadout: (i) => (raw(heartrate, i) === null ? null : `${Math.round(raw(heartrate, i)!)} bpm`),
    },
    pick(heartrate, (v) => v),
  );
  add(
    {
      key: "power",
      label: "Power",
      kind: "line",
      formatAxis: (v) => `${Math.round(v)} W`,
      formatReadout: (i) => (raw(watts, i) === null ? null : `${Math.round(raw(watts, i)!)} W`),
    },
    pick(watts, (v) => v),
  );
  add(
    {
      key: "cadence",
      label: "Cadence",
      kind: "line",
      formatAxis: (v) => `${Math.round(v)} rpm`,
      formatReadout: (i) => (raw(cadence, i) === null ? null : `${Math.round(raw(cadence, i)!)} rpm`),
    },
    pick(cadence, (v) => v),
  );
  if (series.length === 0) return null;

  // Time axis: elapsed seconds, with a break across each pause.
  const tx = new Float64Array(n);
  const breakAfter = new Uint8Array(n);
  let last = 0;
  for (let i = 0; i < n; i++) {
    const t = time[i]!;
    tx[i] = finite(t) ? Math.max(t, last) : last;
    last = tx[i]!;
    if (i > 0 && tx[i]! - tx[i - 1]! > PAUSE_GAP_S) breakAfter[i - 1] = 1;
  }
  const timeAxis: XAxis = {
    axis: "time",
    x: tx,
    breakAfter,
    range: [tx[0]!, tx[n - 1]!],
    unit: "h:mm",
    formatTick: hm,
    steps: TIME_STEPS,
  };

  // Distance axis: a running max, so small GPS decreases don't fold it back.
  const dist = stream("distance");
  let distanceM: Float64Array | undefined;
  let distanceAxis: XAxis | undefined;
  if (dist && dist.some(finite)) {
    distanceM = new Float64Array(n);
    let m = 0;
    for (let i = 0; i < n; i++) {
      const d = dist[i];
      m = finite(d) ? Math.max(m, d) : m;
      distanceM[i] = m;
    }
    if (distanceM[n - 1]! > distanceM[0]!) {
      const dx = distanceM.map((v) => distanceInUnit(v, units));
      distanceAxis = {
        axis: "distance",
        x: dx,
        range: [dx[0]!, dx[n - 1]!],
        unit: distanceUnit(units),
        formatTick: tickNumber,
        steps: NICE_STEPS,
      };
    } else distanceM = undefined;
  }

  return { length: n, time, distanceM, series, axes: { distance: distanceAxis, time: timeAxis } };
}

/** The x axis to draw: distance when asked for and available, else time. */
export const axisFor = (data: ChartData, axis: Axis): XAxis => (axis === "distance" && data.axes.distance) || data.axes.time;

/** Readout entries at a sample: distance, elapsed time, then each series. */
export function readoutAt(data: ChartData, index: number, units: Units): { label: string; value: string | null }[] {
  const i = Math.min(Math.max(0, index), data.length - 1);
  return [
    { label: "Distance", value: data.distanceM ? distance(data.distanceM[i]!, units, 1) : null },
    { label: "Time", value: finite(data.time[i]) ? clock(data.time[i]! - data.time[0]!) : null },
    ...data.series.map((s) => ({ label: s.label, value: s.formatReadout(i) })),
  ];
}

// ── Cursor ──────────────────────────────────────────────────────────────

/** The plot cell column a sample is drawn in. */
export function columnOf(ax: XAxis, index: number, plotColumns: number): number {
  const i = Math.min(Math.max(0, index), ax.x.length - 1);
  return xToCell(ax.x[i]!, ax.range, plotColumns);
}

/** Smallest sample index whose column is ≥ `col` (x is non-decreasing), or the length when none. */
function firstAtOrAfter(ax: XAxis, col: number, plotColumns: number): number {
  let lo = 0;
  let hi = ax.x.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (xToCell(ax.x[mid]!, ax.range, plotColumns) >= col) hi = mid;
    else lo = mid + 1;
  }
  return lo;
}

/**
 * Move the cursor `n` columns (negative is left), stopping at the first and
 * last column. Lands on the first sample of the target column; columns with
 * no samples (a stop or a pause) are skipped in the direction of travel.
 */
export function moveByColumns(ax: XAxis, index: number, n: number, plotColumns: number): number {
  const len = ax.x.length;
  if (len === 0 || plotColumns <= 0) return 0;
  const col = columnOf(ax, index, plotColumns);
  const target = Math.min(plotColumns - 1, Math.max(0, col + n));
  if (n > 0) {
    if (target === col) return index;
    const i = firstAtOrAfter(ax, target, plotColumns);
    return i >= len ? index : i;
  }
  if (n < 0) {
    if (target === col) return index;
    // The last sample at or before the target column, then the first of its column.
    const j = firstAtOrAfter(ax, target + 1, plotColumns) - 1;
    if (j < 0) return 0;
    return firstAtOrAfter(ax, columnOf(ax, j, plotColumns), plotColumns);
  }
  return index;
}

export const cursorStart = () => 0;
export const cursorEnd = (data: ChartData) => data.length - 1;
