/**
 * Segment history: every cached effort on one segment, shaped for the view.
 * Pure: no React or Ink.
 */
import type { SegmentEffortRow } from "../../db/repo.js";
import { resolveOffset } from "../../feed/state.js";
import { dayNumber, parseLocalDate } from "../../format.js";

export interface HistoryBar {
  id: string;
  elapsedS: number;
  startDateLocal: string;
}

export interface HistoryChart {
  /** Timed, dated efforts, oldest first. */
  bars: HistoryBar[];
  /** The fastest effort (the table's `★`). */
  fastestId: string;
  /** The fast end of the scale. */
  fastestS: number;
  /** The slow end of the scale: the slowest time or 1.5 × the fastest, whichever is less. */
  slowS: number;
  /** Whether any effort is slower than `slowS`. */
  capped: boolean;
}

/** How far the slow end of the scale can be from the fastest time. */
export const CAP_FACTOR = 1.5;

export interface SegmentHistory {
  header: { name: string; distanceM: number | null; avgGrade: number | null } | null;
  /** Newest first. */
  rows: SegmentEffortRow[];
  /** The lowest elapsed time; the earliest on ties. Null when no effort has a time. */
  fastest: SegmentEffortRow | null;
  /** Null with fewer than two timed, dated efforts. */
  chart: HistoryChart | null;
  /** Efforts with an elapsed time. */
  timed: number;
}

/** An effort's position on the date axis: its local day plus the time of day, so efforts on one day differ. */
export function effortX(startDateLocal: string): number {
  const m = /T(\d{2}):(\d{2})(?::(\d{2}))?/.exec(startDateLocal);
  const secs = m ? Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3] ?? 0) : 0;
  return dayNumber(parseLocalDate(startDateLocal)) + secs / 86_400;
}

/**
 * The history view's data, from the store's efforts (newest first). The
 * header comes from `currentEffortId`'s effort (the one it was opened from),
 * or the newest when that is gone.
 */
export function buildSegmentHistory(efforts: readonly SegmentEffortRow[], currentEffortId: string): SegmentHistory {
  const rows = [...efforts];
  const current = rows.find((e) => e.id === currentEffortId) ?? rows[0];
  const header = current ? { name: current.name, distanceM: current.distanceM, avgGrade: current.avgGrade } : null;

  let fastest: SegmentEffortRow | null = null;
  // Rows are newest first, so `<=` leaves the earliest of equal times.
  for (const e of rows) {
    if (e.elapsedTimeS === null) continue;
    if (fastest === null || e.elapsedTimeS <= fastest.elapsedTimeS!) fastest = e;
  }

  const bars = rows
    .filter((e) => e.elapsedTimeS !== null && e.startDateLocal !== null)
    .map((e) => ({ id: e.id, elapsedS: e.elapsedTimeS!, startDateLocal: e.startDateLocal!, x: effortX(e.startDateLocal!) }))
    .reverse()
    .sort((a, b) => a.x - b.x)
    .map(({ x: _x, ...b }) => b);
  let chart: HistoryChart | null = null;
  if (bars.length >= 2 && fastest) {
    const fastestS = fastest.elapsedTimeS!;
    const slowest = Math.max(...bars.map((b) => b.elapsedS));
    const slowS = Math.min(slowest, CAP_FACTOR * fastestS);
    chart = { bars, fastestId: fastest.id, fastestS, slowS, capped: slowest > slowS };
  }

  return { header, rows, fastest, chart, timed: rows.filter((e) => e.elapsedTimeS !== null).length };
}

/**
 * A bar's height in eighths of a row, from 1 (the slow end of the scale, and
 * anything past the cap) to `8 × barRows` (the fastest).
 */
export function barHeight(t: number, chart: Pick<HistoryChart, "fastestS" | "slowS">, barRows: number): number {
  const levels = 8 * barRows;
  const { fastestS, slowS } = chart;
  if (slowS <= fastestS) return levels;
  const tc = Math.min(Math.max(t, fastestS), slowS);
  return 1 + Math.round(((levels - 1) * (slowS - tc)) / (slowS - fastestS));
}

export interface ChartWindow {
  /** The bars in view, oldest first. */
  bars: HistoryBar[];
  /** The selected bar's index in `bars`, or null when it isn't on the chart. */
  selected: number | null;
  /** Bars hidden to the right of the window (newer than it). */
  offset: number;
}

/**
 * The bars that fit in `capacity`, scrolled as little as needed to keep the
 * selected effort's bar in view. The offset counts the bars hidden to the
 * right, so older bars added on the left don't move the ones in view. When
 * the selected effort has no bar, the window stays where it was.
 */
export function chartWindow(chart: HistoryChart, selectedId: string | undefined, chartOffset: number, capacity: number): ChartWindow {
  const len = chart.bars.length;
  const size = Math.max(1, Math.min(capacity, len));
  const at = selectedId === undefined ? -1 : chart.bars.findIndex((b) => b.id === selectedId);
  const offset =
    at >= 0 ? resolveOffset(chartOffset, len - 1 - at, size, len) : Math.min(Math.max(chartOffset, 0), len - size);
  const start = len - offset - size;
  const bars = chart.bars.slice(start, start + size);
  const selected = at >= start && at < start + size ? at - start : null;
  return { bars, selected, offset };
}
