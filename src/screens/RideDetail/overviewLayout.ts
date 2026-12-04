import { FRAME } from "../../components/Frame.js";
import { statGridRows } from "../../components/StatGrid.js";
import { ZONE_STRIP_GAP, ZONE_STRIP_ROWS } from "../../components/ZoneStrip.js";

/** The route frame beside the tiles and Details needs this many screen columns, and at least this many rows inside. */
export const ROUTE_MIN_SCREEN = 100;
export const ROUTE_MIN_ROWS = 4;
/** The route frame's widest, border included. */
export const ROUTE_MAX_COLUMNS = 42;
/** The blank column between the left column and the route. */
export const ROUTE_GAP = 1;
export const PROFILE_ROWS = 5;
export const PROFILE_MIN_ROWS = 3;
/** The tallest the profile grows into spare rows. */
export const PROFILE_MAX_ROWS = 12;
/** The blank column inside each side of a framed region (tiles pad themselves). */
export const INSET = 1;
/** Tiles: a value row and a label row. */
const TILE_ROWS = 2;

export interface OverviewInput {
  /** The tab's width and height. */
  width: number;
  height: number;
  /** The terminal's width, which decides whether the route fits beside the left column. */
  screenColumns: number;
  /** Stats in the Details grid. */
  stats: number;
  /** Whether Details ends with the zone strip, and has the FTP note. */
  zoneStrip: boolean;
  ftpNote: boolean;
  route: boolean;
  /** Whether there's an elevation profile to draw. */
  profile: boolean;
  /** Efforts with a badge. */
  highlights: number;
  /** Lines the description wraps to at an inner width; 0 without a description. */
  noteLines: (width: number) => number;
}

export interface OverviewLayout {
  /** False when the tiles and Details don't fit framed: every region is then drawn bare. */
  framed: boolean;
  /** The left column's width (tiles and Details), and its height, borders included. */
  left: number;
  leftRows: number;
  /** The route frame's outer size, as tall as the left column; null when it's not shown. */
  route: { columns: number; rows: number } | null;
  /** Whether a blank line separates the zone strip from what's above it in Details. */
  stripGap: boolean;
  /** Rows inside each region below the left column; 0 when the region is left out. */
  elevationRows: number;
  highlightRows: number;
  notesRows: number;
}

/** A layout attempt, and whether every region below the left column is shown in full. */
type Attempt = { layout: OverviewLayout; whole: boolean };

function attempt(input: OverviewInput, framed: boolean, gap: boolean): Attempt | null {
  const f = framed ? FRAME : 0;
  const pad = framed ? 2 * INSET : 0;
  const { width, height } = input;
  const stripGap = gap && input.zoneStrip;
  const detailsExtra =
    (input.ftpNote ? 1 : 0) + (input.zoneStrip ? ZONE_STRIP_ROWS : 0) + (stripGap ? ZONE_STRIP_GAP : 0);
  const leftRowsAt = (w: number) => TILE_ROWS + f + statGridRows(input.stats, w - f - pad) + detailsExtra + f;

  let left = width;
  let leftRows = leftRowsAt(width);
  let route: OverviewLayout["route"] = null;
  if (input.route && input.screenColumns >= ROUTE_MIN_SCREEN) {
    const columns = Math.min(ROUTE_MAX_COLUMNS, Math.floor(input.screenColumns / 3));
    const narrow = width - columns - ROUTE_GAP;
    const rows = leftRowsAt(narrow);
    if (rows - f >= ROUTE_MIN_ROWS) {
      left = narrow;
      leftRows = rows;
      route = { columns, rows };
    }
  }
  if (framed && leftRows > height) return null;

  // What's left goes to the elevation profile (5 rows, down to 3), then the highlights, then the notes.
  // Each region gets rows only while the ones before it are whole, so the steps happen strictly in order.
  let rest = height - leftRows;
  let whole = true;
  let elevationRows = 0;
  if (input.profile) {
    const rows = Math.min(PROFILE_ROWS, rest - f);
    if (rows >= PROFILE_MIN_ROWS) {
      elevationRows = rows;
      rest -= rows + f;
    }
    whole = elevationRows === PROFILE_ROWS;
  }
  let highlightRows = 0;
  if (input.highlights > 0 && whole) {
    const rows = Math.min(input.highlights, rest - f);
    // When they don't all fit, the last row counts the rest: at least one effort and that row.
    if (rows === input.highlights || rows >= 2) {
      highlightRows = rows;
      rest -= rows + f;
    }
    whole = highlightRows === input.highlights;
  }
  let notesRows = 0;
  const lines = input.noteLines(width - f - pad);
  if (lines > 0 && whole) {
    notesRows = Math.max(0, Math.min(lines, rest - f));
    if (notesRows > 0) rest -= notesRows + f;
  }
  whole &&= notesRows === lines;

  // Rows nobody else wanted grow the profile, so they're the first thing given back as the height shrinks.
  if (whole && elevationRows > 0) elevationRows += Math.max(0, Math.min(rest, PROFILE_MAX_ROWS - elevationRows));

  return { layout: { framed, left, leftRows, route, stripGap, elevationRows, highlightRows, notesRows }, whole };
}

/**
 * Lay out the Overview in `height` rows: the tiles and Details always, with
 * the route beside them on a wide screen; then the elevation profile, the
 * highlights and the notes, each given what's left in that order. As the
 * height shrinks, the profile gives back its extra rows down to 5, then the
 * blank line above the zone strip goes, then the notes, the highlights and
 * the profile. When the tiles and Details don't fit framed, every region is
 * bare (no borders, no blank line) instead. Pure.
 */
export function overviewLayout(input: OverviewInput): OverviewLayout {
  const gapped = input.zoneStrip ? attempt(input, true, true) : null;
  if (gapped?.whole) return gapped.layout;
  return (attempt(input, true, false) ?? attempt(input, false, false)!).layout;
}
