/**
 * The Fitness screen's date axis, tick labels, ranges, cursor and readout.
 * Pure: no React or Ink.
 */
import { type DayPoint, type FitnessTrend, type RideRef, pointOn } from "../../analysis/fitness.js";
import type { LoadMethod } from "../../analysis/load.js";
import { mondayOf } from "../../feed/weekly.js";
import { dayNumber, fromDayNumber } from "../../format.js";
import { type Tick, xToCell } from "../../render/chart.js";
import { type XAxis, moveByColumns } from "../RideDetail/chartData.js";

export type RangeKey = "6w" | "3m" | "1y" | "all";

export const RANGES: readonly { key: RangeKey; label: string; days: number | null }[] = [
  { key: "6w", label: "6 weeks", days: 42 },
  { key: "3m", label: "3 months", days: 91 },
  { key: "1y", label: "1 year", days: 365 },
  { key: "all", label: "all", days: null },
];

/** The days a range covers, ending today; "all" starts at the first ride (or today without rides). */
export function rangeDays(key: RangeKey, today: number, firstDay: number | null): [number, number] {
  const days = RANGES.find((r) => r.key === key)!.days;
  if (days === null) return [Math.min(firstDay ?? today, today), today];
  return [today - days + 1, today];
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** `12 Nov`. */
export const dayMonth = (day: number) => {
  const d = fromDayNumber(day);
  return `${d.day} ${MONTHS[d.month - 1]}`;
};

/** `Thu 12 Nov`, with the year (`Thu 12 Nov 2025`) when it isn't `currentYear`. */
export const longDate = (day: number, currentYear?: number) => {
  const d = fromDayNumber(day);
  const weekday = WEEKDAYS[new Date(day * 86_400_000).getUTCDay()];
  return `${weekday} ${d.day} ${MONTHS[d.month - 1]}${d.year === currentYear ? "" : ` ${d.year}`}`;
};

/** `Nov 2026`. */
export const monthYear = (day: number) => {
  const d = fromDayNumber(day);
  return `${MONTHS[d.month - 1]} ${d.year}`;
};

/** An x axis of day numbers, one per day of the range. */
export function dayAxis(range: readonly [number, number]): XAxis {
  const [from, to] = range;
  const x = new Float64Array(Math.max(1, to - from + 1));
  for (let i = 0; i < x.length; i++) x[i] = from + i;
  return { axis: "day", x, range: [from, to], unit: "", formatTick: dayMonth, steps: [] };
}

/** Candidate tick days within a range, for one step. */
type TickRule = { days: (from: number, to: number) => number[]; label: (day: number) => string };

const everyNDays = (n: number): TickRule => ({
  days: (from, to) => {
    const out: number[] = [];
    for (let d = Math.ceil(from / n) * n; d <= to; d += n) out.push(d);
    return out;
  },
  label: dayMonth,
});

const mondays = (weeks: number): TickRule => ({
  days: (from, to) => {
    const out: number[] = [];
    for (let d = mondayOf(from) + (mondayOf(from) < from ? 7 : 0); d <= to; d += 7) {
      if (Math.round((d - mondayOf(0)) / 7) % weeks === 0) out.push(d);
    }
    return out;
  },
  label: dayMonth,
});

/** Every `n` months (January aligned) from `from`; with `years`, January only, every `n` years. */
const monthStarts = (n: number, unit: "month" | "year"): TickRule => ({
  days: (from, to) => {
    const out: number[] = [];
    const f = fromDayNumber(from);
    let y = f.year;
    let m = f.month;
    for (;;) {
      const d = dayNumber({ year: y, month: m, day: 1 });
      if (d > to) break;
      const ok = unit === "month" ? (m - 1) % n === 0 : m === 1 && y % n === 0;
      if (d >= from && ok) out.push(d);
      if (++m > 12) {
        m = 1;
        y++;
      }
    }
    return out;
  },
  label: unit === "month" ? (d) => MONTHS[fromDayNumber(d).month - 1]! : (d) => String(fromDayNumber(d).year),
});

/** From finest to coarsest; the label style follows the step (`12 Nov`, `Nov`, `2026`). */
const TICK_RULES: readonly TickRule[] = [
  everyNDays(1),
  everyNDays(2),
  mondays(1),
  mondays(2),
  monthStarts(1, "month"),
  monthStarts(2, "month"),
  monthStarts(3, "month"),
  monthStarts(6, "month"),
  monthStarts(1, "year"),
  monthStarts(2, "year"),
  monthStarts(5, "year"),
  monthStarts(10, "year"),
];

/** Date ticks for the range: the finest rule whose labels leave a space between them and fit the width. */
export function dateTicks(range: readonly [number, number], plotColumns: number): Tick[] {
  if (plotColumns <= 0) return [];
  for (const rule of TICK_RULES) {
    const days = rule.days(range[0], range[1]);
    if (days.length === 0) continue;
    const ticks: Tick[] = [];
    let ok = true;
    for (const d of days) {
      const label = rule.label(d);
      const col = xToCell(d, range, plotColumns);
      if (col + label.length > plotColumns) continue;
      const prev = ticks[ticks.length - 1];
      if (prev && col < prev.col + prev.label.length + 1) {
        ok = false;
        break;
      }
      ticks.push({ col, label });
    }
    if (ok && ticks.length > 0) return ticks;
  }
  const label = dayMonth(range[0]);
  return label.length <= plotColumns ? [{ col: 0, label }] : [];
}

/** Move the cursor day `n` columns, as the Charts tab does; it stays within the range. */
export function moveCursor(ax: XAxis, day: number, n: number, plotColumns: number): number {
  const index = Math.min(Math.max(0, day - ax.range[0]), ax.x.length - 1);
  return ax.x[moveByColumns(ax, index, n, plotColumns)]!;
}

/** The cursor's day after a range change: kept when inside the new range, otherwise today. */
export function cursorForRange(day: number, range: readonly [number, number], today: number): number {
  return day >= range[0] && day <= range[1] ? day : today;
}

export const METHOD_LABEL: Record<LoadMethod, string> = {
  power: "power",
  hr: "HR",
  estimate: "estimated",
  none: "no load",
};

export interface ReadoutRide {
  name: string;
  /** `45 (HR)`, `110 (estimated)`, `no load`. */
  value: string;
}

export interface DayReadout {
  date: string;
  /** Null before the first ride. */
  point: DayPoint | null;
  load: number;
  rides: ReadoutRide[];
  rest: boolean;
}

function rideValue(r: RideRef): string {
  if (r.load === null) return "no load";
  return `${Math.round(r.load)} (${r.lowConfidence && r.method !== "estimate" ? "estimated" : METHOD_LABEL[r.method]})`;
}

/** What the readout shows for a day: date, CTL/ATL/TSB, total load, and each ride. */
export function readoutFor(trend: FitnessTrend, day: number): DayReadout {
  const p = pointOn(trend, day) ?? null;
  const rides = (p?.rides ?? []).map((r) => ({ name: r.name, value: rideValue(r) }));
  return { date: longDate(day, fromDayNumber(trend.today).year), point: p, load: p?.load ?? 0, rides, rest: rides.length === 0 };
}

/** Whole numbers with a true minus sign, `+` on request; never `-0`. */
export function signed(n: number, opts: { plus?: boolean; decimals?: number } = {}): string {
  const d = opts.decimals ?? 0;
  const r = Number(n.toFixed(d));
  const s = Math.abs(r).toFixed(d);
  if (r < 0) return `−${s}`;
  return opts.plus && r > 0 ? `+${s}` : s;
}
