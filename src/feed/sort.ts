import type { FeedRide } from "../db/repo.js";
import { isIndoor, RIDE_CATEGORIES, rideCategory } from "../ride.js";
import type { ColumnId } from "./columns.js";

/** Every column can be sorted on. */
export type SortColumn = ColumnId;
export type SortDir = "asc" | "desc";

export interface FeedSort {
  column: SortColumn;
  dir: SortDir;
}

/** The order the cache lists rides in: newest first. */
export const DEFAULT_SORT: FeedSort = { column: "date", dir: "desc" };

export const isDefaultSort = (s: FeedSort) => s.column === DEFAULT_SORT.column && s.dir === DEFAULT_SORT.dir;

/** Biggest (or newest) first, except the name (A→Z) and the type (the filter's order, indoor first). */
export const firstDirection = (column: SortColumn): SortDir => (column === "name" || column === "type" ? "asc" : "desc");

/** `s` on `column`: reverse the current sort, or start a new one in its first direction. */
export function nextSort(current: FeedSort, column: SortColumn): FeedSort {
  if (current.column === column) return { column, dir: current.dir === "asc" ? "desc" : "asc" };
  return { column, dir: firstDirection(column) };
}

type Key = number | string | null;

const KEYS: Record<SortColumn, (r: FeedRide) => Key> = {
  date: (r) => r.startDateUtc,
  // The filter's order, not the alphabet; an unknown sport type sorts as missing.
  type: (r) => {
    const c = rideCategory(r);
    return c === undefined ? null : RIDE_CATEGORIES.indexOf(c);
  },
  name: (r) => r.name,
  distance: (r) => r.distanceM,
  time: (r) => r.movingTimeS,
  elevation: (r) => r.elevationGainM,
  speed: (r) => r.avgSpeedMps,
  hr: (r) => r.avgHr,
  // Outdoor power is shown blank (it's Strava's estimate), so it sorts as missing.
  power: (r) => (isIndoor(r) ? r.avgWatts : null),
  // A PR count of 0 is a real value, even though it's shown blank.
  pr: (r) => r.prCount,
  effort: (r) => r.sufferScore,
};

const collator = new Intl.Collator(undefined, { sensitivity: "base", numeric: true });

function compareKeys(a: Key, b: Key): number {
  if (typeof a === "string" && typeof b === "string") return collator.compare(a, b);
  return (a as number) - (b as number);
}

/** Newest first, then the highest id: the repository's own order. */
function newestFirst(a: FeedRide, b: FeedRide): number {
  if (a.startDateUtc !== b.startDateUtc) return a.startDateUtc < b.startDateUtc ? 1 : -1;
  return b.id - a.id;
}

/** A sorted copy: missing values last in both directions, ties newest first. */
export function sortRides(rides: readonly FeedRide[], sort: FeedSort): FeedRide[] {
  const key = KEYS[sort.column];
  const sign = sort.dir === "asc" ? 1 : -1;
  const keyed = rides.map((r) => ({ r, k: key(r) }));
  keyed.sort((x, y) => {
    if (x.k === null || y.k === null) {
      if (x.k !== y.k) return x.k === null ? 1 : -1;
    } else {
      // date keys are compared as plain strings: ISO timestamps order correctly that way
      const c = sort.column === "date" ? (x.k < y.k ? -1 : x.k > y.k ? 1 : 0) : compareKeys(x.k, y.k);
      if (c !== 0) return sign * c;
    }
    return newestFirst(x.r, y.r);
  });
  return keyed.map((e) => e.r);
}
