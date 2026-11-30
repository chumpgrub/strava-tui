/**
 * Fitness (CTL), fatigue (ATL) and form (TSB) from per-ride loads, plus the
 * form label, ramp rate and period totals. Days are day numbers (`format.ts`)
 * of each ride's local date. Pure: no SQLite or Ink.
 */
import { mondayOf } from "../feed/weekly.js";
import { dayNumber, fromDayNumber, parseLocalDate } from "../format.js";
import type { LoadMethod } from "./load.js";

export const CTL_DAYS = 42;
export const ATL_DAYS = 7;

export interface TrendRide {
  id: number;
  name: string;
  startDateLocal: string;
  distanceM: number;
  movingTimeS: number;
  elevationGainM: number | null;
  load: number | null;
  method: LoadMethod;
  lowConfidence: boolean;
}

export type RideRef = Pick<TrendRide, "id" | "name" | "load" | "method" | "lowConfidence">;

export interface DayPoint {
  day: number;
  load: number;
  ctl: number;
  atl: number;
  tsb: number;
  /** Rides that started this day, in start order. */
  rides: RideRef[];
}

export interface FitnessTrend {
  /** One point per day from the first ride's day to today; empty without rides. */
  days: DayPoint[];
  firstDay: number | null;
  today: number;
}

export const rideDay = (r: Pick<TrendRide, "startDateLocal">): number => dayNumber(parseLocalDate(r.startDateLocal));

/** Daily load summed by local date, then the CTL/ATL/TSB recursions, unrounded. */
export function fitnessTrend(rides: readonly TrendRide[], today: number): FitnessTrend {
  const byDay = new Map<number, TrendRide[]>();
  let first = Infinity;
  for (const r of rides) {
    const d = rideDay(r);
    if (d > today) continue;
    if (d < first) first = d;
    const list = byDay.get(d);
    if (list) list.push(r);
    else byDay.set(d, [r]);
  }
  if (first === Infinity) return { days: [], firstDay: null, today };

  const days: DayPoint[] = [];
  let ctl = 0;
  let atl = 0;
  for (let day = first; day <= today; day++) {
    const list = (byDay.get(day) ?? []).slice().sort((a, b) => a.startDateLocal.localeCompare(b.startDateLocal));
    const load = list.reduce((sum, r) => sum + (r.load ?? 0), 0);
    const tsb = ctl - atl;
    ctl += (load - ctl) / CTL_DAYS;
    atl += (load - atl) / ATL_DAYS;
    days.push({
      day,
      load,
      ctl,
      atl,
      tsb,
      rides: list.map((r) => ({ id: r.id, name: r.name, load: r.load, method: r.method, lowConfidence: r.lowConfidence })),
    });
  }
  return { days, firstDay: first, today };
}

/** The point for a day, if it's within the trend. */
export function pointOn(trend: FitnessTrend, day: number): DayPoint | undefined {
  if (trend.firstDay === null) return undefined;
  return trend.days[day - trend.firstDay];
}

/** CTL on a day; 0 before the first ride. */
function ctlOn(trend: FitnessTrend, day: number): number {
  return pointOn(trend, day)?.ctl ?? 0;
}

export type FormLabel = "Fresh" | "Neutral" | "Optimal" | "Overreaching";

/** Above 5 Fresh; −10 to 5 Neutral; −30 to below −10 Optimal; below −30 Overreaching. */
export function formLabel(tsb: number): FormLabel {
  if (tsb > 5) return "Fresh";
  if (tsb >= -10) return "Neutral";
  if (tsb >= -30) return "Optimal";
  return "Overreaching";
}

/** CTL on `day` (default today) minus CTL seven days earlier. */
export function fitnessChange(trend: FitnessTrend, day = trend.today): number {
  return ctlOn(trend, day) - ctlOn(trend, day - 7);
}

/** Average weekly CTL change over the 28 days to `day` (default today). */
export function rampRate(trend: FitnessTrend, day = trend.today): number {
  return (ctlOn(trend, day) - ctlOn(trend, day - 28)) / 4;
}

export interface PeriodTotal {
  /** First day of the period (a Monday, or the 1st of a month). */
  start: number;
  rides: number;
  distanceM: number;
  movingTimeS: number;
  elevationGainM: number;
  load: number;
}

export type Period = "week" | "month";

/** First day of the period containing `day`. */
export function periodStart(day: number, period: Period): number {
  if (period === "week") return mondayOf(day);
  const d = fromDayNumber(day);
  return dayNumber({ year: d.year, month: d.month, day: 1 });
}

function nextPeriod(start: number, period: Period): number {
  if (period === "week") return start + 7;
  const d = fromDayNumber(start);
  return dayNumber({ year: d.month === 12 ? d.year + 1 : d.year, month: d.month === 12 ? 1 : d.month + 1, day: 1 });
}

/**
 * Totals per week (Monday to Sunday) or calendar month for every period
 * overlapping `[from, to]`, zeros included, newest first.
 */
export function periodTotals(rides: readonly TrendRide[], range: readonly [number, number], period: Period): PeriodTotal[] {
  const [from, to] = range;
  const out: PeriodTotal[] = [];
  const index = new Map<number, PeriodTotal>();
  for (let s = periodStart(from, period); s <= to; s = nextPeriod(s, period)) {
    const p: PeriodTotal = { start: s, rides: 0, distanceM: 0, movingTimeS: 0, elevationGainM: 0, load: 0 };
    out.push(p);
    index.set(s, p);
  }
  for (const r of rides) {
    const d = rideDay(r);
    if (d < periodStart(from, period) || d > to) continue;
    const p = index.get(periodStart(d, period));
    if (!p) continue;
    p.rides++;
    p.distanceM += r.distanceM;
    p.movingTimeS += r.movingTimeS;
    p.elevationGainM += r.elevationGainM ?? 0;
    p.load += r.load ?? 0;
  }
  return out.reverse();
}

export interface MethodCounts {
  power: number;
  hr: number;
  estimate: number;
  none: number;
  lowConfidence: number;
}

/** How many rides in `[from, to]` used each load method. */
export function methodCounts(rides: readonly TrendRide[], range: readonly [number, number]): MethodCounts {
  const c: MethodCounts = { power: 0, hr: 0, estimate: 0, none: 0, lowConfidence: 0 };
  for (const r of rides) {
    const d = rideDay(r);
    if (d < range[0] || d > range[1]) continue;
    c[r.method]++;
    if (r.lowConfidence) c.lowConfidence++;
  }
  return c;
}
