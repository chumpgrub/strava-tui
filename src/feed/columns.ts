import type { Units } from "../config.js";
import type { FeedRide } from "../db/repo.js";
import { distance, duration, elevation, grouped, rideDate, speed } from "../format.js";
import { categoryLabel, isIndoor, rideCategory } from "../ride.js";
import type { SortColumn } from "./sort.js";

export type ColumnId =
  | "date"
  | "type"
  | "name"
  | "distance"
  | "time"
  | "elevation"
  | "speed"
  | "hr"
  | "power"
  | "pr"
  | "effort";

export interface ColumnSpec {
  id: ColumnId;
  title: string;
  /** Fixed width; the name column takes what's left. */
  width: number;
  align: "left" | "right";
}

/** Display order. */
export const COLUMNS: readonly ColumnSpec[] = [
  { id: "date", title: "Date", width: 11, align: "left" },
  { id: "type", title: "Type", width: 10, align: "left" },
  { id: "name", title: "Name", width: 0, align: "left" },
  { id: "distance", title: "Dist", width: 9, align: "right" },
  { id: "time", title: "Time", width: 8, align: "right" },
  { id: "elevation", title: "Elev", width: 9, align: "right" },
  { id: "speed", title: "Speed", width: 10, align: "right" },
  { id: "hr", title: "HR", width: 4, align: "right" },
  { id: "power", title: "Power", width: 6, align: "right" },
  { id: "pr", title: "PRs", width: 4, align: "right" },
  { id: "effort", title: "RE", width: 4, align: "right" },
];

/** Dropped first to last when the terminal is too narrow. */
export const DROP_ORDER: readonly ColumnId[] = ["type", "effort", "pr", "power", "elevation", "speed", "hr", "time"];
export const MIN_NAME_WIDTH = 10;
export const GAP = 1;

export interface Layout {
  columns: ColumnSpec[];
  nameWidth: number;
}

/** The columns beside the side panel: none of them is dropped. */
export const SLIM_COLUMNS: readonly ColumnId[] = ["date", "type", "name", "distance", "time", "elevation"];

/**
 * Columns that fit in `width` cells, with the name column taking the rest.
 * `slim` is the set beside the side panel, which drops nothing.
 */
export function layoutColumns(width: number, slim = false): Layout {
  if (slim) {
    const columns = COLUMNS.filter((c) => SLIM_COLUMNS.includes(c.id));
    const fixed = columns.reduce((sum, c) => sum + c.width, 0) + GAP * (columns.length - 1);
    return { columns, nameWidth: Math.max(1, width - fixed) };
  }
  const dropped = new Set<ColumnId>();
  const visible = () => COLUMNS.filter((c) => !dropped.has(c.id));
  const nameWidth = () => {
    const cols = visible();
    const fixed = cols.reduce((sum, c) => sum + c.width, 0);
    return width - fixed - GAP * (cols.length - 1);
  };
  for (const id of DROP_ORDER) {
    if (nameWidth() >= MIN_NAME_WIDTH) break;
    dropped.add(id);
  }
  return { columns: visible(), nameWidth: Math.max(1, nameWidth()) };
}

/** Total cells the visible columns occupy, gaps included. */
export function layoutWidth(l: Layout): number {
  return l.columns.reduce((sum, c) => sum + (c.id === "name" ? l.nameWidth : c.width), 0) + GAP * (l.columns.length - 1);
}

/** The layout's titled (sortable) columns, in display order. */
export function sortableColumns(l: Layout): SortColumn[] {
  return l.columns.map((c) => c.id);
}

/** The cursor column, or the nearest visible titled column to its left when it has been dropped. */
export function effectiveCursor(cursor: SortColumn, l: Layout): SortColumn {
  const visible = new Set<ColumnId>(sortableColumns(l));
  const order = COLUMNS.map((c) => c.id);
  for (let i = order.indexOf(cursor); i >= 0; i--) {
    const id = order[i]!;
    if (visible.has(id)) return id;
  }
  return "date"; // never dropped
}

export interface Cell {
  text: string;
  muted?: boolean;
}

const MISSING: Cell = { text: "—", muted: true };
const BLANK: Cell = { text: "" };

export function rideCells(r: FeedRide, units: Units, now: Date): Record<ColumnId, Cell> {
  const indoor = isIndoor(r);
  const category = rideCategory(r);
  const opt = (v: number | null, f: (n: number) => string): Cell => (v === null ? MISSING : { text: f(v) });
  return {
    date: { text: rideDate(r.startDateLocal, now) },
    type: category ? { text: categoryLabel(category) } : MISSING,
    name: { text: r.name },
    distance: { text: distance(r.distanceM, units) },
    time: { text: duration(r.movingTimeS) },
    elevation: opt(r.elevationGainM, (m) => elevation(m, units)),
    speed: opt(r.avgSpeedMps, (v) => speed(v, units)),
    hr: opt(r.avgHr, (v) => String(Math.round(v))),
    // Power only for indoor rides: outdoor watts are Strava's estimate.
    power: indoor ? opt(r.avgWatts, (w) => `${Math.round(w)} W`) : BLANK,
    pr: r.prCount === 0 ? BLANK : opt(r.prCount, (n) => String(n)),
    effort: opt(r.sufferScore, (n) => grouped(n)),
  };
}
