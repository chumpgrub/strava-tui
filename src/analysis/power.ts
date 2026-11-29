import { sampleDurations } from "./samples.js";

const ROLLING_S = 30;

/**
 * Resample to one value per second (step-hold), leaving pauses out rather than
 * filling them. Missing values (dropouts) count as 0 W.
 */
export function resample1s(time: readonly number[], values: readonly (number | null)[]): number[] {
  const durations = sampleDurations(time);
  const out: number[] = [];
  for (let i = 0; i < time.length; i++) {
    const v = values[i] ?? 0;
    for (let k = 0; k < (durations[i] ?? 0); k++) out.push(v);
  }
  return out;
}

/** Fourth root of the mean fourth power of the 30 s rolling average; null under 30 s. */
export function normalizedPower(perSecond: readonly number[]): number | null {
  if (perSecond.length < ROLLING_S) return null;
  let window = 0;
  let sum4 = 0;
  let n = 0;
  for (let i = 0; i < perSecond.length; i++) {
    window += perSecond[i]!;
    if (i >= ROLLING_S) window -= perSecond[i - ROLLING_S]!;
    if (i >= ROLLING_S - 1) {
      const avg = window / ROLLING_S;
      sum4 += avg ** 4;
      n++;
    }
  }
  return (sum4 / n) ** 0.25;
}

export function intensityFactor(np: number, ftp: number): number {
  return np / ftp;
}

/** TSS = (duration × NP × IF) / (FTP × 3600) × 100, whole number. */
export function tss(movingTimeS: number, np: number, ftp: number): number {
  return Math.round(((movingTimeS * np * intensityFactor(np, ftp)) / (ftp * 3600)) * 100);
}

export function maxPower(watts: readonly (number | null)[]): number | null {
  let max: number | null = null;
  for (const w of watts) if (w !== null && (max === null || w > max)) max = w;
  return max;
}

export interface PowerMetrics {
  np: number | null;
  intensityFactor: number | null;
  tss: number | null;
  maxPower: number | null;
}

/** NP, IF, TSS and max power for a ride; FTP may be unknown. */
export function powerMetrics(opts: {
  time?: readonly number[];
  watts?: readonly (number | null)[];
  movingTimeS: number;
  ftp: number | null;
  /** Strava's max power, used when there's no stream. */
  fallbackMax?: number | null;
}): PowerMetrics {
  if (!opts.time || !opts.watts || opts.watts.length === 0) {
    return { np: null, intensityFactor: null, tss: null, maxPower: opts.fallbackMax ?? null };
  }
  const np = normalizedPower(resample1s(opts.time, opts.watts));
  const ftp = opts.ftp;
  return {
    np,
    intensityFactor: np !== null && ftp ? intensityFactor(np, ftp) : null,
    tss: np !== null && ftp ? tss(opts.movingTimeS, np, ftp) : null,
    maxPower: maxPower(opts.watts),
  };
}
