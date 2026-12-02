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

export type FeedStep = "full" | "compact" | "flat";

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
export function feedLayout(rows: number, extras: number): FeedLayout {
  const avail = rows - SHELL_ROWS;
  const tableFixed = FRAME + 1 + extras;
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
