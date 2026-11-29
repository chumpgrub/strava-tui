import type { FeedRide } from "../db/repo.js";
import { dayNumber, localToday, parseLocalDate } from "../format.js";

export const WEEKS = 12;
const BARS = ["▁", "▂", "▃", "▄", "▅", "▆", "▇", "█"];

/** Day number of the Monday on or before `day` (1970-01-01 was a Thursday). */
export function mondayOf(day: number): number {
  const weekday = (day + 3) % 7; // 0 = Monday
  return day - ((weekday + 7) % 7);
}

export interface WeeklyTotals {
  /** Metres per week, oldest first; the last entry is the current week. */
  weeks: number[];
  thisWeek: number;
  average: number;
}

export function weeklyDistance(rides: readonly Pick<FeedRide, "startDateLocal" | "distanceM">[], now: Date): WeeklyTotals {
  const current = mondayOf(dayNumber(localToday(now)));
  const first = current - (WEEKS - 1) * 7;
  const weeks = new Array<number>(WEEKS).fill(0);
  for (const r of rides) {
    const monday = mondayOf(dayNumber(parseLocalDate(r.startDateLocal)));
    if (monday < first || monday > current) continue;
    weeks[(monday - first) / 7]! += r.distanceM;
  }
  const total = weeks.reduce((a, b) => a + b, 0);
  return { weeks, thisWeek: weeks[WEEKS - 1]!, average: total / WEEKS };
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
