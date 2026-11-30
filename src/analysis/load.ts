/**
 * A training load (TSS units) for each ride: power TSS indoors, hrTSS from the
 * heart-rate stream, or a low-confidence estimate from the summary's average
 * heart rate. Pure: no SQLite or Ink.
 */
import type { StreamType, StreamValues } from "../api/types.js";
import { normalizedPower, resample1s, tss } from "./power.js";
import { sampleDurations } from "./samples.js";

export type LoadMethod = "power" | "hr" | "estimate" | "none";

export interface RideLoad {
  /** Whole TSS units; null when the ride has no load. */
  load: number | null;
  method: LoadMethod;
  lowConfidence: boolean;
}

/**
 * hrTSS per hour by heart rate as a percentage of LTHR: `[lowerPercent, perHour]`,
 * ascending. A heart rate earns the rate of the last band whose lower bound it reaches.
 */
export const HR_RATES: readonly (readonly [number, number])[] = [
  [0, 30],
  [81, 55],
  [90, 70],
  [94, 80],
  [100, 100],
  [103, 120],
  [106, 140],
];

/** Load per hour for a heart rate, relative to LTHR. */
export function hrRate(bpm: number, lthr: number): number {
  let rate = HR_RATES[0]![1];
  // bpm × 100 against percent × LTHR, with a tolerance, so an exact boundary isn't lost to float error.
  for (const [lower, perHour] of HR_RATES) if (bpm * 100 >= lower * lthr - 1e-6) rate = perHour;
  return rate;
}

/** hrTSS for a ride's heart-rate stream; pauses (gaps over 30 s) and missing samples earn nothing. */
export function hrLoad(time: readonly number[], heartrate: readonly (number | null | undefined)[], lthr: number): number {
  const durations = sampleDurations(time);
  let total = 0;
  for (let i = 0; i < time.length; i++) {
    const hr = heartrate[i];
    if (typeof hr !== "number" || !Number.isFinite(hr)) continue;
    total += ((durations[i] ?? 0) * hrRate(hr, lthr)) / 3600;
  }
  return Math.round(total);
}

/** Seconds of the ride with a power value. */
function powerSeconds(time: readonly number[], watts: readonly (number | null)[]): number {
  const durations = sampleDurations(time);
  let s = 0;
  for (let i = 0; i < time.length; i++) if (typeof watts[i] === "number") s += durations[i] ?? 0;
  return s;
}

type StreamGetter = <K extends StreamType>(type: K) => StreamValues[K] | undefined;

export interface RideLoadInput {
  indoor: boolean;
  movingTimeS: number;
  avgHr: number | null;
  /** Reads a cached stream; undefined when the ride's streams aren't cached. */
  stream?: StreamGetter;
  ftp: number | null;
  lthr: number | null;
}

const MIN_POWER_S = 30;

/** The ride's load by the first method that applies: power, heart rate, estimate, none. */
export function rideLoad(input: RideLoadInput): RideLoad {
  const { stream, ftp, lthr } = input;
  const time = stream?.("time");

  if (input.indoor && ftp && time && time.length > 0) {
    const watts = stream?.("watts");
    if (watts && powerSeconds(time, watts) >= MIN_POWER_S) {
      const np = normalizedPower(resample1s(time, watts));
      if (np !== null) return { load: tss(input.movingTimeS, np, ftp), method: "power", lowConfidence: false };
    }
  }

  if (lthr && time && time.length > 0) {
    const hr = stream?.("heartrate");
    if (hr && hr.some((v) => typeof v === "number")) return { load: hrLoad(time, hr, lthr), method: "hr", lowConfidence: false };
  }

  if (lthr && typeof input.avgHr === "number" && input.avgHr > 0) {
    const load = Math.round((input.movingTimeS / 3600) * hrRate(input.avgHr, lthr));
    return { load, method: "estimate", lowConfidence: true };
  }

  return { load: null, method: "none", lowConfidence: false };
}
