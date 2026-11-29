import { PAUSE_GAP_S } from "./samples.js";

export interface Split {
  /** 1-based */
  index: number;
  distanceM: number;
  /** Moving time, as Strava reports splits. */
  timeS: number;
  avgSpeedMps: number | null;
  elevationChangeM: number | null;
  avgHr: number | null;
}

/** Splits shorter than this share of a full split are dropped. */
const MIN_PARTIAL = 0.1;

/** Value of `ys` at `x` by linear interpolation over non-decreasing `xs`, from index `from`. */
function interpolate(xs: readonly number[], ys: readonly number[], x: number, from: number): { y: number; at: number } {
  let i = from;
  while (i < xs.length - 2 && xs[i + 1]! < x) i++;
  const x0 = xs[i]!;
  const x1 = xs[i + 1] ?? x0;
  const y0 = ys[i]!;
  const y1 = ys[i + 1] ?? y0;
  const f = x1 === x0 ? 0 : Math.min(1, Math.max(0, (x - x0) / (x1 - x0)));
  return { y: y0 + (y1 - y0) * f, at: i };
}

/** Time-weighted (step-hold) average of `values` over [t0, t1], ignoring pauses. */
function weightedAverage(time: readonly number[], values: readonly number[], t0: number, t1: number): number | null {
  let sum = 0;
  let weight = 0;
  for (let i = 0; i < time.length - 1; i++) {
    const a = time[i]!;
    const b = time[i + 1]!;
    if (b <= t0) continue;
    if (a >= t1) break;
    if (b - a > PAUSE_GAP_S) continue;
    const w = Math.min(b, t1) - Math.max(a, t0);
    if (w > 0 && values[i] !== undefined) {
      sum += values[i]! * w;
      weight += w;
    }
  }
  return weight > 0 ? sum / weight : null;
}

/**
 * Moving seconds in [t0, t1]: each interval counts when the sample ending it is
 * moving (per Strava's `moving` stream), or, without that stream, when it is no
 * longer than a pause gap.
 */
function movingTime(time: readonly number[], moving: readonly boolean[] | undefined, t0: number, t1: number): number {
  let sum = 0;
  for (let i = 0; i < time.length - 1; i++) {
    const a = time[i]!;
    const b = time[i + 1]!;
    if (b <= t0) continue;
    if (a >= t1) break;
    const counts = moving ? moving[i + 1] === true : b - a <= PAUSE_GAP_S;
    if (counts) sum += Math.max(0, Math.min(b, t1) - Math.max(a, t0));
  }
  return sum;
}

/** Splits every `unitM` metres, with boundaries interpolated between samples. */
export function distanceSplits(opts: {
  distance: readonly number[];
  time: readonly number[];
  unitM: number;
  altitude?: readonly number[];
  heartrate?: readonly number[];
  moving?: readonly boolean[];
}): Split[] {
  const n = Math.min(opts.distance.length, opts.time.length);
  if (n < 2) return [];
  // Guard against small backwards steps in the distance stream.
  const dist: number[] = [];
  let maxSoFar = -Infinity;
  for (let i = 0; i < n; i++) dist.push((maxSoFar = Math.max(maxSoFar, opts.distance[i]!)));
  const time = opts.time.slice(0, n);
  const start = dist[0]!;
  const total = dist[n - 1]! - start;
  const full = Math.floor(total / opts.unitM);
  const remainder = total - full * opts.unitM;
  const boundaries = Array.from({ length: full }, (_, k) => start + (k + 1) * opts.unitM);
  if (remainder >= MIN_PARTIAL * opts.unitM) boundaries.push(dist[n - 1]!);

  const altitude = opts.altitude && opts.altitude.length >= n ? opts.altitude : undefined;
  const hr = opts.heartrate && opts.heartrate.length >= n ? opts.heartrate : undefined;
  const moving = opts.moving && opts.moving.length >= n ? opts.moving : undefined;

  const splits: Split[] = [];
  let prevD = start;
  let prevT = time[0]!;
  let prevAlt = altitude?.[0];
  let cursor = 0;
  boundaries.forEach((d, k) => {
    const t = interpolate(dist, time, d, cursor);
    cursor = t.at;
    const alt = altitude ? interpolate(dist, altitude, d, cursor).y : undefined;
    const timeS = movingTime(time, moving, prevT, t.y);
    const distanceM = d - prevD;
    splits.push({
      index: k + 1,
      distanceM,
      timeS,
      avgSpeedMps: timeS > 0 ? distanceM / timeS : null,
      elevationChangeM: alt !== undefined && prevAlt !== undefined ? alt - prevAlt : null,
      avgHr: hr ? weightedAverage(time, hr, prevT, t.y) : null,
    });
    prevD = d;
    prevT = t.y;
    prevAlt = alt;
  });
  return splits;
}
