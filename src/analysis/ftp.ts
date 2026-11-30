import type { AthleteZones } from "../api/types.js";
import { hrZones } from "./zones.js";

export type FtpSource = "config" | "strava";
export type LthrSource = "config" | "strava-zones" | "max-hr";

/** The effective FTP with where it came from: config override, then Strava's, else null. */
export function resolveFtp(
  configFtp: number | undefined,
  stravaFtp: number | null | undefined,
): { watts: number; source: FtpSource } | null {
  if (configFtp !== undefined) return { watts: configFtp, source: "config" };
  if (typeof stravaFtp === "number" && stravaFtp > 0) return { watts: stravaFtp, source: "strava" };
  return null;
}

/** FTP to use for IF, TSS and power zones: config override, then Strava's, else unknown. */
export function effectiveFtp(configFtp: number | undefined, stravaFtp: number | null | undefined): number | null {
  return resolveFtp(configFtp, stravaFtp)?.watts ?? null;
}

/** Share of max HR taken as LTHR when only `max_hr` is known. */
export const LTHR_OF_MAX_HR = 0.89;

/**
 * Lactate threshold heart rate: the `lthr` config value, else the lower bound
 * of Strava's heart-rate zone 4 (with at least four zones), else 89 % of the
 * `max_hr` config value, else unknown.
 */
export function effectiveLthr(
  configLthr: number | undefined,
  zones: AthleteZones | undefined,
  configMaxHr: number | undefined,
): { bpm: number; source: LthrSource } | null {
  if (configLthr !== undefined) return { bpm: configLthr, source: "config" };
  const hr = hrZones(zones);
  if (hr && hr.length >= 4 && hr[3]!.min > 0) return { bpm: hr[3]!.min, source: "strava-zones" };
  if (configMaxHr !== undefined) return { bpm: Math.round(configMaxHr * LTHR_OF_MAX_HR), source: "max-hr" };
  return null;
}
