import type { AthleteZones, ZoneRange } from "../api/types.js";
import { sampleDurations } from "./samples.js";

/** Half-open zone: min ≤ v < max; the top zone has no max. */
export interface Zone {
  min: number;
  max: number | null;
}

/** Strava's `{min, max: -1}` zones as half-open bounds. */
export function normalizeStravaZones(zones: readonly ZoneRange[] | undefined | null): Zone[] | null {
  if (!zones || zones.length === 0) return null;
  // The top zone is open-ended, whatever its max says.
  return zones.map((z, i) => ({ min: z.min, max: i === zones.length - 1 || z.max === -1 ? null : z.max }));
}

const COGGAN = [0, 0.55, 0.75, 0.9, 1.05, 1.2, 1.5] as const;

/** Coggan's seven power zones from FTP, rounded to whole watts. */
export function cogganZones(ftp: number): Zone[] {
  const lows = COGGAN.map((p) => Math.round(p * ftp));
  return lows.map((min, i) => ({ min, max: lows[i + 1] ?? null }));
}

export function zoneIndex(v: number, zones: readonly Zone[]): number {
  for (let i = zones.length - 1; i >= 0; i--) if (v >= zones[i]!.min) return i;
  return 0;
}

/** Seconds per zone; pauses (gaps over 30 s) and missing values are not counted. */
export function timeInZones(time: readonly number[], values: readonly (number | null)[], zones: readonly Zone[]): number[] {
  const out = zones.map(() => 0);
  const durations = sampleDurations(time);
  for (let i = 0; i < time.length; i++) {
    const v = values[i];
    if (v === null || v === undefined) continue;
    out[zoneIndex(v, zones)]! += durations[i] ?? 0;
  }
  return out;
}

export function hrZones(zones: AthleteZones | undefined): Zone[] | null {
  return normalizeStravaZones(zones?.heart_rate?.zones);
}

/**
 * Power zones: Coggan from the config FTP when it's set; otherwise Strava's
 * power zones, or Coggan from Strava's FTP when Strava returns none.
 */
export function powerZones(opts: { configFtp?: number; zones?: AthleteZones; stravaFtp?: number | null }): Zone[] | null {
  if (opts.configFtp !== undefined) return cogganZones(opts.configFtp);
  const strava = normalizeStravaZones(opts.zones?.power?.zones);
  if (strava) return strava;
  if (typeof opts.stravaFtp === "number" && opts.stravaFtp > 0) return cogganZones(opts.stravaFtp);
  return null;
}
