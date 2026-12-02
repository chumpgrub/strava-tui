/**
 * The lens: the rides the feed's table lists (filters and search applied, sort
 * ignored), and what the side panel computes from it. Pure: no React or Ink.
 */
import type { Units } from "../config.js";
import type { FeedRide } from "../db/repo.js";
import { dayNumber, distanceInUnit, distanceUnit, elevationInUnit, fromDayNumber, grouped, localToday, parseLocalDate } from "../format.js";
import { describeFilters, type Filters, isValidDate } from "./filter.js";
import { resolveOffset } from "./state.js";
import { mondayOf } from "./weekly.js";

export type LensMetric = "distance" | "time" | "elevation";

/** Hours for indoor, climbing for mtb and e-mtb, distance for everything else. */
export function lensMetric(f: Pick<Filters, "type">): LensMetric {
  if (f.type === "indoor") return "time";
  if (f.type === "mtb" || f.type === "emtb") return "elevation";
  return "distance";
}

/** A ride's value of `metric`: metres, seconds or metres (a missing elevation counts as 0). */
export function metricValue(r: Pick<FeedRide, "distanceM" | "movingTimeS" | "elevationGainM">, metric: LensMetric): number {
  if (metric === "time") return r.movingTimeS;
  if (metric === "elevation") return r.elevationGainM ?? 0;
  return r.distanceM;
}

/** The chart title's word for `metric`: `Weekly distance`, `Weekly time`, `Weekly climbing`. */
export const METRIC_TITLES: Record<LensMetric, string> = { distance: "distance", time: "time", elevation: "climbing" };

const elevationUnit = (units: Units) => (units === "imperial" ? "ft" : "m");

/** A total of `metric`, rounded, with its unit: `74 mi`, `12 h`, `8,200 ft`. */
export function metricRounded(v: number, metric: LensMetric, units: Units): string {
  if (metric === "time") return `${grouped(v / 3600)} h`;
  if (metric === "elevation") return `${grouped(elevationInUnit(v, units))} ${elevationUnit(units)}`;
  return `${grouped(distanceInUnit(v, units))} ${distanceUnit(units)}`;
}

/** A total of `metric` to one decimal (elevation stays whole): `52.3 mi`, `4.2 h`, `3,200 ft`. */
export function metricPrecise(v: number, metric: LensMetric, units: Units): string {
  if (metric === "time") return `${(v / 3600).toFixed(1)} h`;
  if (metric === "elevation") return `${grouped(elevationInUnit(v, units))} ${elevationUnit(units)}`;
  return `${distanceInUnit(v, units).toFixed(1)} ${distanceUnit(units)}`;
}

const rideDay = (r: Pick<FeedRide, "startDateLocal">) => dayNumber(parseLocalDate(r.startDateLocal));

/** The first day of the lens's oldest ride, or undefined for an empty lens. */
function firstRideDay(rides: readonly Pick<FeedRide, "startDateLocal">[]): number | undefined {
  let first: number | undefined;
  for (const r of rides) {
    const d = rideDay(r);
    if (first === undefined || d < first) first = d;
  }
  return first;
}

export interface WeekRange {
  /** Day number of the first week's Monday. */
  first: number;
  /** Day number of the last week's Monday. */
  last: number;
  /** The range's first and last days (the chart and calendar leave days outside it blank). */
  fromDay: number;
  toDay: number;
}

/**
 * The weeks the date filter covers, as Monday day numbers: `30d`, `90d` and
 * `year` run from the week of their first day to the current week; `custom`
 * from the week of `from` to the week of `to`; `all` from the first matching
 * ride's week to the current week. An open end uses the first matching ride
 * (or today, for an empty lens) and the current week.
 */
export function weekRange(f: Filters, rides: readonly Pick<FeedRide, "startDateLocal">[], now: Date): WeekRange {
  const today = dayNumber(localToday(now));
  const oldest = () => firstRideDay(rides) ?? today;
  let fromDay: number;
  let toDay = today;
  switch (f.date) {
    case "30d":
      fromDay = today - 29;
      break;
    case "90d":
      fromDay = today - 89;
      break;
    case "year":
      fromDay = dayNumber({ year: now.getFullYear(), month: 1, day: 1 });
      break;
    case "custom":
      fromDay = f.from && isValidDate(f.from) ? dayNumber(parseLocalDate(f.from)) : oldest();
      if (f.to && isValidDate(f.to)) toDay = dayNumber(parseLocalDate(f.to));
      break;
    case "all":
      fromDay = oldest();
      break;
  }
  if (fromDay > toDay) fromDay = toDay;
  return { first: mondayOf(fromDay), last: mondayOf(toDay), fromDay, toDay };
}

/** The number of weeks in `range`. */
export const weekCount = (range: Pick<WeekRange, "first" | "last">): number => (range.last - range.first) / 7 + 1;

/** One total of `metric` per week of `range`, oldest first. Rides outside it are left out. */
export function lensWeeks(rides: readonly FeedRide[], metric: LensMetric, range: Pick<WeekRange, "first" | "last">): number[] {
  const weeks = new Array<number>(weekCount(range)).fill(0);
  for (const r of rides) {
    const monday = mondayOf(rideDay(r));
    if (monday < range.first || monday > range.last) continue;
    weeks[(monday - range.first) / 7]! += metricValue(r, metric);
  }
  return weeks;
}

/** Totals of `metric` per day from `fromDay` to `toDay` (inclusive); days without rides are absent. */
export function lensDays(rides: readonly FeedRide[], metric: LensMetric, fromDay: number, toDay: number): Map<number, number> {
  const days = new Map<number, number>();
  for (const r of rides) {
    const d = rideDay(r);
    if (d < fromDay || d > toDay) continue;
    days.set(d, (days.get(d) ?? 0) + metricValue(r, metric));
  }
  return days;
}

/** Bars that fit in a plot `plot` columns wide, one column each with a gap between. */
export const weekCapacity = (plot: number): number => Math.max(1, Math.floor((plot + 1) / 2));

export interface WeekWindow {
  /** Day number of the first Monday in view. */
  firstWeek: number;
  /** Weeks in view. */
  count: number;
  /** The selected week's index in view, or null without a selection. */
  selected: number | null;
  /** Weeks hidden to the right of the view (newer than it). */
  offset: number;
}

/**
 * The weeks of `range` that fit in `capacity`, counted from the right end. With
 * a selected week (its Monday), the view pans as little as needed to keep it in
 * view; without one, the view rests on the right end.
 */
export function weekWindow(range: Pick<WeekRange, "first" | "last">, selectedWeek: number | null, offset: number, capacity: number): WeekWindow {
  const len = weekCount(range);
  const count = Math.max(1, Math.min(capacity, len));
  const at = selectedWeek === null || selectedWeek < range.first || selectedWeek > range.last ? -1 : (selectedWeek - range.first) / 7;
  const off = at >= 0 ? resolveOffset(offset, len - 1 - at, count, len) : 0;
  const start = len - off - count;
  return { firstWeek: range.first + start * 7, count, selected: at >= 0 ? at - start : null, offset: off };
}

/** `9,999` as is, `10,000` and above in thousands: `141k`. */
export function abbreviate(n: number): string {
  const r = Math.round(n);
  return r >= 10_000 ? `${grouped(r / 1000)}k` : grouped(r);
}

export interface Tile {
  value: string;
  label: string;
  /** True for Strava's own figures (indoor power and energy). */
  strava?: boolean;
  /** Unavailable (`—`) or still loading (`…`): shown dimmed. */
  muted?: boolean;
}

/**
 * The four headline totals over the lens: rides, distance, time and climbing.
 * For `indoor`, distance and climbing give way to Strava's average power (over
 * the rides that have it) and total energy.
 */
export function tiles(rides: readonly FeedRide[], f: Pick<Filters, "type">, units: Units): Tile[] {
  let dist = 0;
  let time = 0;
  let elev = 0;
  let watts = 0;
  let withWatts = 0;
  let kj = 0;
  for (const r of rides) {
    dist += r.distanceM;
    time += r.movingTimeS;
    elev += r.elevationGainM ?? 0;
    if (r.avgWatts !== null) {
      watts += r.avgWatts;
      withWatts++;
    }
    kj += r.kilojoules ?? 0;
  }
  const count: Tile = { value: abbreviate(rides.length), label: "rides" };
  const hours: Tile = { value: `${abbreviate(time / 3600)} h`, label: "time" };
  if (f.type === "indoor") {
    return [
      count,
      hours,
      { value: `${withWatts === 0 ? 0 : Math.round(watts / withWatts)} W`, label: "avg power", strava: true },
      { value: abbreviate(kj), label: "kJ", strava: true },
    ];
  }
  return [
    count,
    { value: `${abbreviate(distanceInUnit(dist, units))} ${distanceUnit(units)}`, label: "distance" },
    hours,
    { value: `${abbreviate(elevationInUnit(elev, units))} ${elevationUnit(units)}`, label: "climbing" },
  ];
}

/** The filter description (`indoor · this year`) or `all rides`, then `· "<search>"` when searching. */
export function lensName(f: Filters, search: string, units: Units, bikeName: (id: string) => string): string {
  const base = describeFilters(f, units, bikeName) || "all rides";
  return search === "" ? base : `${base} · "${search}"`;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** The months a run of days spans: `Jul–Nov`, `Nov`, or `Nov '25–Feb '26` across a year end. */
export function monthSpan(fromDay: number, toDay: number): string {
  const a = fromDayNumber(fromDay);
  const b = fromDayNumber(Math.max(fromDay, toDay));
  if (a.year !== b.year) return `${MONTHS[a.month - 1]} '${String(a.year % 100).padStart(2, "0")}–${MONTHS[b.month - 1]} '${String(b.year % 100).padStart(2, "0")}`;
  return a.month === b.month ? MONTHS[a.month - 1]! : `${MONTHS[a.month - 1]}–${MONTHS[b.month - 1]}`;
}
