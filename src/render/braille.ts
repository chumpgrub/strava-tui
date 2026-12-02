/**
 * A braille dot canvas: each terminal cell holds 2×4 dots, drawn with the
 * Unicode braille block (U+2800–U+28FF). Pure: no React or Ink.
 */

/** Bit for dot (dx, dy) within a cell, per the Unicode braille layout. */
const DOT_BITS = [
  [0x01, 0x08],
  [0x02, 0x10],
  [0x04, 0x20],
  [0x40, 0x80],
] as const;

export interface Cell {
  ch: string;
  color?: string;
  /** Drawn in inverse video (the calendar's selected day). */
  inverse?: boolean;
}

export interface Run {
  text: string;
  color?: string;
  inverse?: boolean;
}

export class BrailleCanvas {
  readonly dotWidth: number;
  readonly dotHeight: number;
  private readonly bits: Uint8Array;
  private readonly colors: (string | undefined)[];

  constructor(
    readonly columns: number,
    readonly rows: number,
  ) {
    this.columns = Math.max(0, Math.floor(columns));
    this.rows = Math.max(0, Math.floor(rows));
    this.dotWidth = this.columns * 2;
    this.dotHeight = this.rows * 4;
    this.bits = new Uint8Array(this.columns * this.rows);
    this.colors = new Array<string | undefined>(this.columns * this.rows);
  }

  /**
   * Set one dot. Dots outside the canvas are ignored. A `null` colour clears
   * the cell's colour (the default foreground wins over earlier writes).
   */
  set(x: number, y: number, color?: string | null): void {
    x = Math.round(x);
    y = Math.round(y);
    if (x < 0 || y < 0 || x >= this.dotWidth || y >= this.dotHeight) return;
    const i = (y >> 2) * this.columns + (x >> 1);
    this.bits[i]! |= DOT_BITS[y & 3]![x & 1]!;
    if (color !== undefined) this.colors[i] = color ?? undefined;
  }

  /** A straight line between two dots (Bresenham), clipped to the canvas. */
  line(x0: number, y0: number, x1: number, y1: number, color?: string | null): void {
    x0 = Math.round(x0);
    y0 = Math.round(y0);
    x1 = Math.round(x1);
    y1 = Math.round(y1);
    const dx = Math.abs(x1 - x0);
    const dy = -Math.abs(y1 - y0);
    const sx = x0 < x1 ? 1 : -1;
    const sy = y0 < y1 ? 1 : -1;
    let err = dx + dy;
    for (;;) {
      this.set(x0, y0, color);
      if (x0 === x1 && y0 === y1) return;
      const e2 = 2 * err;
      if (e2 >= dy) {
        err += dy;
        x0 += sx;
      }
      if (e2 <= dx) {
        err += dx;
        y0 += sy;
      }
    }
  }

  /** Fill dot column `x` from `y` down to the bottom of the canvas. */
  fillDown(x: number, y: number, color?: string): void {
    for (let yy = Math.max(0, Math.round(y)); yy < this.dotHeight; yy++) this.set(x, yy, color);
  }

  /** The canvas as rows of cells, each exactly `columns` wide. */
  cells(): Cell[][] {
    const out: Cell[][] = [];
    for (let r = 0; r < this.rows; r++) {
      const row: Cell[] = [];
      for (let c = 0; c < this.columns; c++) {
        const i = r * this.columns + c;
        const b = this.bits[i]!;
        const color = this.colors[i];
        row.push(b === 0 ? { ch: " " } : color === undefined ? { ch: String.fromCharCode(0x2800 + b) } : { ch: String.fromCharCode(0x2800 + b), color });
      }
      out.push(row);
    }
    return out;
  }
}

/** Plain text of a row of cells (no colour). */
export const rowText = (row: readonly Cell[]): string => row.map((c) => c.ch).join("");

/**
 * Merge adjacent cells with the same colour into runs. The `overlay` column,
 * when given, renders inverse (the chart cursor). The `mark`, when given,
 * replaces one cell with its glyph in inverse (the map cursor).
 */
export function toRuns(row: readonly Cell[], overlay?: number, mark?: { col: number; ch: string }): Run[] {
  const runs: Run[] = [];
  row.forEach((orig, i) => {
    const marked = mark !== undefined && i === mark.col;
    const cell: Cell = marked ? { ch: mark.ch } : orig;
    const inverse = i === overlay || marked || Boolean(orig.inverse);
    const last = runs[runs.length - 1];
    // A blank cell shows no colour, so it can join whatever run precedes it.
    const joins = last !== undefined && Boolean(last.inverse) === inverse && (cell.ch === " " || last.color === cell.color);
    if (joins) {
      last.text += cell.ch;
      return;
    }
    const run: Run = { text: cell.ch };
    if (cell.ch !== " " && cell.color !== undefined) run.color = cell.color;
    if (inverse) run.inverse = true;
    runs.push(run);
  });
  return runs;
}
