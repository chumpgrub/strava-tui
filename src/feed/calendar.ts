/**
 * The side panel's calendar heatmap: seven rows (Monday to Sunday), one column
 * group per week, lined up with the weekly chart's bars. Pure: no React or Ink.
 */
import { barMiddle, barStart } from "../render/bars.js";
import type { Cell } from "../render/braille.js";
import { ACCENT, ROUTE_DIM } from "../render/palette.js";

/** Shades for the four levels, lowest first. */
export const SHADES = ["░", "▒", "▓", "█"] as const;
export const NO_RIDE = "·";
export const DAY_INITIALS = ["M", "T", "W", "T", "F", "S", "S"] as const;

/** A day's level, 1 to 4, relative to the largest day in view (`ceil(4 × v / max)`); 0 for no riding. */
export function shadeLevel(v: number, max: number): number {
  if (v <= 0 || max <= 0) return 0;
  return Math.min(4, Math.max(1, Math.ceil((4 * v) / max)));
}

/**
 * Rows of cells for `count` weeks from `firstMonday`, each week `barWidth`
 * cells wide with a 1-column gap (as `barStart` places the chart's bars).
 * Days with riding are shaded in the accent colour, days without show a muted
 * `·`, and days outside `fromDay`–`toDay` (before the range, or after today)
 * are blank. The selected day is drawn in inverse video.
 */
export function calendarCells(
  days: ReadonlyMap<number, number>,
  firstMonday: number,
  count: number,
  barWidth: number,
  bounds: { fromDay: number; toDay: number },
  selectedDay: number | null,
): Cell[][] {
  const lastDay = firstMonday + count * 7 - 1;
  let max = 0;
  for (const [d, v] of days) if (d >= firstMonday && d <= lastDay && d >= bounds.fromDay && d <= bounds.toDay) max = Math.max(max, v);
  const total = Math.max(0, count * (barWidth + 1) - 1);
  return Array.from({ length: 7 }, (_, weekday) => {
    const line: Cell[] = Array.from({ length: total }, () => ({ ch: " " }));
    for (let w = 0; w < count; w++) {
      const day = firstMonday + w * 7 + weekday;
      if (day < bounds.fromDay || day > bounds.toDay) continue;
      const level = shadeLevel(days.get(day) ?? 0, max);
      const inverse = day === selectedDay;
      for (let c = 0; c < barWidth; c++) {
        const col = barStart(w, barWidth) + c;
        if (level > 0) line[col] = { ch: SHADES[level - 1]!, color: ACCENT, ...(inverse ? { inverse } : {}) };
        else if (col === barMiddle(w, barWidth)) line[col] = { ch: NO_RIDE, color: ROUTE_DIM, ...(inverse ? { inverse } : {}) };
        else if (inverse) line[col] = { ch: " ", inverse };
      }
    }
    return line;
  });
}
