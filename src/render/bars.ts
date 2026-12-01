/**
 * Vertical bars drawn with block eighths (`▁▂▃▄▅▆▇█`), each `barWidth`
 * columns wide with a blank column between neighbours. Pure: no React or Ink.
 */
import type { Cell } from "./braille.js";

const EIGHTHS = " ▁▂▃▄▅▆▇█";

/** The widest a bar gets, however few there are. */
export const MAX_BAR_WIDTH = 8;

/** The widest bars (up to `max`, at least 1) that fit `n` bars and their gaps in `columns`. */
export function barWidth(n: number, columns: number, max = MAX_BAR_WIDTH): number {
  if (n <= 0) return max;
  return Math.min(max, Math.max(1, Math.floor((columns + 1) / n) - 1));
}

/** The first column of bar `i`. */
export const barStart = (i: number, width: number): number => i * (width + 1);

/** The middle column of bar `i` (left of middle for even widths), where its markers go. */
export const barMiddle = (i: number, width: number): number => barStart(i, width) + Math.floor((width - 1) / 2);

/**
 * A `rows`-high grid, `n × (width + 1) − 1` wide, for `n` bars. Each height
 * is in eighths of a row (0 to `8 × rows`); `colors[i]` colours bar `i`.
 */
export function barCells(heights: readonly number[], rows: number, colors?: readonly (string | undefined)[], width = 1): Cell[][] {
  const total = Math.max(0, heights.length * (width + 1) - 1);
  return Array.from({ length: rows }, (_, r) => {
    const line: Cell[] = Array.from({ length: total }, () => ({ ch: " " }));
    const below = 8 * (rows - 1 - r);
    heights.forEach((h, i) => {
      const n = Math.min(Math.max(Math.round(h) - below, 0), 8);
      const color = colors?.[i];
      const cell = (): Cell => (n > 0 && color !== undefined ? { ch: EIGHTHS[n]!, color } : { ch: EIGHTHS[n]! });
      for (let c = 0; c < width; c++) line[barStart(i, width) + c] = cell();
    });
    return line;
  });
}
