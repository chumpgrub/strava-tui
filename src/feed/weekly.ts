import type { FeedRide } from "../db/repo.js";
import { dayNumber, fromDayNumber, localToday, parseLocalDate } from "../format.js";
import type { Tick } from "../render/chart.js";
import { barStart } from "../render/bars.js";

export const WEEKS = 12;
const BARS = ["▁", "▂", "▃", "▄", "▅", "▆", "▇", "█"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Day number of the Monday on or before `day` (1970-01-01 was a Thursday). */
export function mondayOf(day: number): number {
  const weekday = (day + 3) % 7; // 0 = Monday
  return day - ((weekday + 7) % 7);
}

export interface WeeklyTotals {
  /** Metres per week, oldest first; the last entry is the current week. */
  weeks: number[];
  /** Day number of the first week's Monday. */
  firstMonday: number;
  thisWeek: number;
  thisWeekRides: number;
  thisWeekTimeS: number;
  average: number;
}

export function weeklyDistance(
  rides: readonly Pick<FeedRide, "startDateLocal" | "distanceM" | "movingTimeS">[],
  now: Date,
): WeeklyTotals {
  const current = mondayOf(dayNumber(localToday(now)));
  const first = current - (WEEKS - 1) * 7;
  const weeks = new Array<number>(WEEKS).fill(0);
  let thisWeekRides = 0;
  let thisWeekTimeS = 0;
  for (const r of rides) {
    const monday = mondayOf(dayNumber(parseLocalDate(r.startDateLocal)));
    if (monday < first || monday > current) continue;
    weeks[(monday - first) / 7]! += r.distanceM;
    if (monday === current) {
      thisWeekRides++;
      thisWeekTimeS += r.movingTimeS;
    }
  }
  const total = weeks.reduce((a, b) => a + b, 0);
  return { weeks, firstMonday: first, thisWeek: weeks[WEEKS - 1]!, thisWeekRides, thisWeekTimeS, average: total / WEEKS };
}

/** This week against the average, as a rounded percentage; `null` when the average is zero. */
export function vsAverage(t: Pick<WeeklyTotals, "thisWeek" | "average">): number | null {
  if (t.average <= 0) return null;
  return Math.round(((t.thisWeek - t.average) / t.average) * 100);
}

/**
 * Month labels for an axis under `weeks` bars of `barWidth` columns: the first
 * bar gets its Monday's month, and each later bar whose week holds a 1st gets
 * that month. A label that would touch the one before it is left out.
 */
export function monthTicks(firstMonday: number, weeks: number, barWidth: number): Tick[] {
  const ticks: Tick[] = [];
  for (let i = 0; i < weeks; i++) {
    const monday = firstMonday + i * 7;
    let month: number | undefined;
    if (i === 0) month = fromDayNumber(monday).month;
    else
      for (let d = 0; d < 7; d++) {
        const date = fromDayNumber(monday + d);
        if (date.day === 1) month = date.month;
      }
    if (month === undefined) continue;
    const col = barStart(i, barWidth);
    const prev = ticks[ticks.length - 1];
    if (prev && col < prev.col + prev.label.length + 1) continue;
    ticks.push({ col, label: MONTHS[month - 1]! });
  }
  return ticks;
}

/** Block-character sparkline: zero is the lowest bar, the largest value the highest. */
export function sparkline(values: readonly number[]): string {
  const max = Math.max(0, ...values);
  return values
    .map((v) => {
      if (v <= 0 || max === 0) return BARS[0];
      return BARS[Math.max(1, Math.round((v / max) * (BARS.length - 1)))];
    })
    .join("");
}
