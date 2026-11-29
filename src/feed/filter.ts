import type { Units } from "../config.js";
import type { FeedRide } from "../db/repo.js";
import { dayNumber, distanceInUnit, distanceUnit, localToday, parseLocalDate } from "../format.js";
import { fuzzyMatch } from "./fuzzy.js";

export type DatePreset = "all" | "30d" | "90d" | "year" | "custom";
export type Environment = "all" | "outdoor" | "indoor";
export type BikeFilter = { kind: "any" } | { kind: "gear"; id: string } | { kind: "none" } | { kind: "unknown" };

export interface Filters {
  date: DatePreset;
  /** Custom range, inclusive, as YYYY-MM-DD (either side optional). */
  from?: string;
  to?: string;
  env: Environment;
  bike: BikeFilter;
  /** Minimum distance in the configured unit (km or mi). */
  minDistance?: number;
}

export const DEFAULT_FILTERS: Filters = { date: "all", env: "all", bike: { kind: "any" } };

export function isIndoor(r: Pick<FeedRide, "sportType" | "trainer">): boolean {
  return r.sportType === "VirtualRide" || r.trainer;
}

/** Strict YYYY-MM-DD that names a real calendar day. */
export function isValidDate(s: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const t = new Date(Date.UTC(y, mo - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === mo - 1 && t.getUTCDate() === d;
}

export function isFiltered(f: Filters): boolean {
  return f.date !== "all" || f.env !== "all" || f.bike.kind !== "any" || (f.minDistance ?? 0) > 0;
}

export interface FilterContext {
  now: Date;
  units: Units;
  /** Gear ids that are cached as named bikes. */
  knownGear: ReadonlySet<string>;
}

function datePredicate(f: Filters, now: Date): (day: number) => boolean {
  const today = dayNumber(localToday(now));
  switch (f.date) {
    case "all":
      return () => true;
    case "30d":
      return (d) => d > today - 30;
    case "90d":
      return (d) => d > today - 90;
    case "year": {
      const start = dayNumber({ year: now.getFullYear(), month: 1, day: 1 });
      return (d) => d >= start;
    }
    case "custom": {
      const from = f.from && isValidDate(f.from) ? dayNumber(parseLocalDate(f.from)) : -Infinity;
      const to = f.to && isValidDate(f.to) ? dayNumber(parseLocalDate(f.to)) : Infinity;
      return (d) => d >= from && d <= to;
    }
  }
}

/** Rides matching both the filters and the fuzzy search, order preserved. */
export function applyFilters(rides: readonly FeedRide[], f: Filters, search: string, ctx: FilterContext): FeedRide[] {
  const inRange = datePredicate(f, ctx.now);
  const min = f.minDistance ?? 0;
  return rides.filter((r) => {
    if (f.env === "indoor" && !isIndoor(r)) return false;
    if (f.env === "outdoor" && isIndoor(r)) return false;
    switch (f.bike.kind) {
      case "gear":
        if (r.gearId !== f.bike.id) return false;
        break;
      case "none":
        if (r.gearId) return false;
        break;
      case "unknown":
        if (!r.gearId || ctx.knownGear.has(r.gearId)) return false;
        break;
    }
    if (min > 0 && distanceInUnit(r.distanceM, ctx.units) < min) return false;
    if (f.date !== "all" && !inRange(dayNumber(parseLocalDate(r.startDateLocal)))) return false;
    return search === "" || fuzzyMatch(search, r.name);
  });
}

const DATE_LABELS: Record<Exclude<DatePreset, "custom">, string> = {
  all: "all time",
  "30d": "last 30 days",
  "90d": "last 90 days",
  year: "this year",
};

/** One-line summary of the active filters, e.g. "indoor · last 30 days · ≥ 50 km". */
export function describeFilters(f: Filters, units: Units, bikeName: (id: string) => string): string {
  const parts: string[] = [];
  if (f.env !== "all") parts.push(f.env);
  if (f.date === "custom") parts.push(`${f.from || "…"} – ${f.to || "…"}`);
  else if (f.date !== "all") parts.push(DATE_LABELS[f.date]);
  if (f.bike.kind === "gear") parts.push(`bike: ${bikeName(f.bike.id)}`);
  else if (f.bike.kind === "none") parts.push("no bike");
  else if (f.bike.kind === "unknown") parts.push("unknown bike");
  if ((f.minDistance ?? 0) > 0) parts.push(`≥ ${f.minDistance} ${distanceUnit(units)}`);
  return parts.join(" · ");
}
