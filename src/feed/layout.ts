import { FRAME } from "../components/Frame.js";

/** Rows used by the shell around the feed: header, main padding, status bar. */
export const SHELL_ROWS = 5;
/** Ride rows the table keeps whenever the weekly band is shown. */
export const MIN_TABLE_ROWS = 10;
const MAX_BAR_ROWS = 5;
const MIN_BAR_ROWS = 3;
const COMPACT_BAR_ROWS = 2;
/** The peak label above the bars, the stats line, and the axis row (full band only). */
const LABEL_ROWS = 1;
const STATS_ROWS = 1;
const AXIS_ROWS = 1;

export type FeedStep = "full" | "compact" | "flat" | "panel";

export interface FeedLayout {
  step: FeedStep;
  /** Bar rows in the band; 0 for the flat step. */
  barRows: number;
  /** Ride rows the table shows. */
  tableRows: number;
}

/**
 * Split the terminal's `rows` between the weekly band and the table. `extras`
 * counts the summary line and the search box, which sit above the table's
 * header. The band gives up rows before the table does: a full band (peak
 * label, 3–5 bar rows, axis and stats), then a compact one (peak label, 2 bar
 * rows and stats), then the
 * one-line sparkline with no frames.
 */
export function feedLayout(rows: number, extras: number, panel = false): FeedLayout {
  const avail = rows - SHELL_ROWS;
  const tableFixed = FRAME + 1 + extras;
  // Beside the side panel there's no band: the table takes the full height.
  if (panel) return { step: "panel", barRows: 0, tableRows: Math.max(1, avail - tableFixed) };
  const barRows = Math.min(MAX_BAR_ROWS, avail - tableFixed - MIN_TABLE_ROWS - (FRAME + LABEL_ROWS + AXIS_ROWS + STATS_ROWS));
  if (barRows >= MIN_BAR_ROWS) {
    const band = FRAME + LABEL_ROWS + barRows + AXIS_ROWS + STATS_ROWS;
    return { step: "full", barRows, tableRows: avail - band - tableFixed };
  }
  const compact = FRAME + LABEL_ROWS + COMPACT_BAR_ROWS + STATS_ROWS;
  if (avail - tableFixed - compact >= MIN_TABLE_ROWS) {
    return { step: "compact", barRows: COMPACT_BAR_ROWS, tableRows: avail - compact - tableFixed };
  }
  return flatLayout(rows, extras);
}

/** The flat step: the sparkline line and the table's header, with no frames. */
export function flatLayout(rows: number, extras: number): FeedLayout {
  return { step: "flat", barRows: 0, tableRows: Math.max(3, rows - SHELL_ROWS - 1 - 1 - extras) };
}

// ── Side panel ──────────────────────────────────────────────────────────

/** The narrowest the slim table gets beside the panel, borders and marker included. */
export const SLIM_TABLE_MIN = 77;
export const PANEL_MIN = 40;
export const PANEL_MAX = 64;
/** The blank column between the table and the panel. */
export const PANEL_GAP = 1;

/**
 * The side panel's width for a terminal `columns` wide: 40% of the feed's
 * width, between 40 and 64, never leaving the table under 77 columns. 0 when
 * the panel doesn't fit (under 120 columns).
 */
export function panelWidth(columns: number): number {
  const w = columns - 2; // the shell's padding
  const panel = Math.min(PANEL_MAX, Math.max(PANEL_MIN, Math.floor(0.4 * w)), w - PANEL_GAP - SLIM_TABLE_MIN);
  return panel >= PANEL_MIN ? panel : 0;
}

/** Tiles: border, values and labels. */
export const TILES_ROWS = FRAME + 2;
/** The ride card's border and three lines of numbers. */
export const CARD_ROWS = FRAME + 3;
/** The weekly chart around its bars: border, peak label, axis and stats. */
export const CHART_FIXED_ROWS = FRAME + 3;
/** The calendar: border and seven days. */
export const CALENDAR_ROWS = FRAME + 7;
const PANEL_MIN_BARS = 2;
const PANEL_MAX_BARS = 5;
const MAP_MIN = 5;
const MAP_MAX = 12;

export interface PanelLayout {
  /** The weekly chart's bar rows (2 to 5). */
  barRows: number;
  /** The calendar's rows, border included: 9 or 0. */
  calendarRows: number;
  /** The ride card's map rows: 0, or 5 to 12. */
  mapRows: number;
}

/**
 * Split the feed's height between the panels: the tiles, a 2-row chart and
 * the card's numbers always; then chart rows up to 5, the card's map (at least
 * 5 rows), the calendar (whole or not at all), and the map up to 12 rows.
 * Null when the feed is too short for the panel.
 */
export function panelLayout(rows: number): PanelLayout | null {
  const avail = rows - SHELL_ROWS;
  const fixed = TILES_ROWS + CHART_FIXED_ROWS + PANEL_MIN_BARS + CARD_ROWS;
  if (avail < fixed) return null;
  let extra = avail - fixed;
  const more = Math.min(PANEL_MAX_BARS - PANEL_MIN_BARS, extra);
  extra -= more;
  let mapRows = extra >= MAP_MIN ? MAP_MIN : 0;
  extra -= mapRows;
  const calendarRows = extra >= CALENDAR_ROWS ? CALENDAR_ROWS : 0;
  extra -= calendarRows;
  if (mapRows > 0) mapRows += Math.min(extra, MAP_MAX - mapRows);
  return { barRows: PANEL_MIN_BARS + more, calendarRows, mapRows };
}
