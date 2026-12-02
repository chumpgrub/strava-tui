/**
 * The side panel's ride card: the selected ride's detail that the slim table
 * leaves out. Pure: no React or Ink.
 */
import type { Units } from "../config.js";
import type { CachedActivity } from "../db/repo.js";
import { distanceInUnit, elevationInUnit, grouped, rideDate, speed } from "../format.js";
import { categoryLabel, isIndoor, rideCategory } from "../ride.js";

export interface Part {
  text: string;
  muted?: boolean;
}

export type CardActivity = Pick<
  CachedActivity,
  | "sportType"
  | "trainer"
  | "startDateLocal"
  | "distanceM"
  | "elevationGainM"
  | "avgSpeedMps"
  | "maxSpeedMps"
  | "avgHr"
  | "maxHr"
  | "avgWatts"
  | "weightedAvgWatts"
  | "prCount"
  | "sufferScore"
> & { raw: Readonly<Record<string, unknown>> };

const DASH: Part = { text: "—", muted: true };
const SEP: Part = { text: " · ", muted: true };

/** `v` formatted, or a muted `—`. */
const opt = (v: number | null | undefined, f: (n: number) => string): Part =>
  v === null || v === undefined || !Number.isFinite(v) ? DASH : { text: f(v) };

/** Join groups of parts with a muted ` · `. */
function joined(groups: Part[][]): Part[] {
  return groups.flatMap((g, i) => (i === 0 ? g : [SEP, ...g]));
}

/** Climbing per distance (`112 ft/mi`, `21 m/km`), or null without both. */
export function climbRate(elevationM: number | null, distanceM: number, units: Units): number | null {
  if (elevationM === null || distanceM <= 0) return null;
  return elevationInUnit(elevationM, units) / distanceInUnit(distanceM, units);
}

/**
 * The card's three lines: date, type and bike; a line by type (power for
 * indoor, climbing rate for mtb, speeds otherwise); heart rate, relative
 * effort and PRs. Missing values are a muted `—`.
 */
export function cardLines(a: CardActivity, gearName: string | null, units: Units, now: Date): Part[][] {
  const category = rideCategory(a);
  const head: Part[][] = [[{ text: rideDate(a.startDateLocal, now) }], [category ? { text: categoryLabel(category) } : DASH]];
  if (gearName) head.push([{ text: gearName }]);

  let second: Part[][];
  if (isIndoor(a)) {
    const kj = typeof a.raw.kilojoules === "number" ? a.raw.kilojoules : null;
    second = [
      [opt(a.avgWatts, (w) => `${Math.round(w)}`), { text: " W" }],
      [opt(a.weightedAvgWatts, (w) => `${Math.round(w)}`), { text: " W wtd" }],
      [opt(kj, (k) => grouped(k)), { text: " kJ" }],
    ];
  } else if (category === "mtb" || category === "emtb") {
    const unit = units === "imperial" ? "ft/mi" : "m/km";
    second = [
      [opt(climbRate(a.elevationGainM, a.distanceM, units), (v) => grouped(v)), { text: ` ${unit}` }],
      [opt(a.avgSpeedMps, (v) => speed(v, units))],
    ];
  } else {
    second = [[opt(a.avgSpeedMps, (v) => speed(v, units))], [{ text: "max " }, opt(a.maxSpeedMps, (v) => speed(v, units))]];
  }

  const hr = (v: number | null) => opt(v, (n) => String(Math.round(n)));
  const third: Part[][] = [
    [{ text: "HR " }, hr(a.avgHr), { text: " / " }, hr(a.maxHr)],
    [{ text: "RE " }, opt(a.sufferScore, (n) => grouped(n))],
  ];
  if (a.prCount) third.push([{ text: `★ ${a.prCount} ${a.prCount === 1 ? "PR" : "PRs"}` }]);

  return [joined(head), joined(second), joined(third)];
}

/** Plain text of a line (for tests). */
export const lineText = (parts: readonly Part[]): string => parts.map((p) => p.text).join("");
