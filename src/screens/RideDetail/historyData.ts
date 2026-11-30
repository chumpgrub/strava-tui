/**
 * Segment history: every cached effort on one segment, shaped for the view.
 * Pure: no React or Ink.
 */
import type { SegmentEffortRow } from "../../db/repo.js";
import { dayNumber, parseLocalDate } from "../../format.js";

export interface HistoryChart {
  /** Day number plus the fraction of the day, in date order. */
  x: number[];
  /** Elapsed seconds, one per x. */
  y: number[];
  /** Effort ID per point, to place the selection marker. */
  ids: string[];
  /** The first to last effort, padded by a day on each side. */
  range: [number, number];
}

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

  const points = rows
    .filter((e) => e.elapsedTimeS !== null && e.startDateLocal !== null)
    .map((e) => ({ x: effortX(e.startDateLocal!), y: e.elapsedTimeS!, id: e.id }))
    .reverse()
    .sort((a, b) => a.x - b.x);
  const chart: HistoryChart | null =
    points.length < 2
      ? null
      : {
          x: points.map((p) => p.x),
          y: points.map((p) => p.y),
          ids: points.map((p) => p.id),
          range: [points[0]!.x - 1, points[points.length - 1]!.x + 1],
        };

  return { header, rows, fastest, chart, timed: rows.filter((e) => e.elapsedTimeS !== null).length };
}
