import { describe, expect, test } from "vitest";
import { BrailleCanvas, rowText, toRuns } from "../src/render/braille.js";

const text = (c: BrailleCanvas) => c.cells().map(rowText);

describe("braille canvas", () => {
  test("dot (1, 3) is ⢀; a full cell is ⣿; an empty cell is a space", () => {
    const one = new BrailleCanvas(1, 1);
    one.set(1, 3);
    expect(text(one)).toEqual(["⢀"]);

    const full = new BrailleCanvas(2, 1);
    for (let x = 0; x < 2; x++) for (let y = 0; y < 4; y++) full.set(x, y);
    expect(text(full)).toEqual(["⣿ "]);
  });

  test("dots outside the canvas are ignored", () => {
    const c = new BrailleCanvas(10, 2);
    expect(() => {
      c.set(-1, 2);
      c.set(40, 0);
      c.set(0, 8);
    }).not.toThrow();
    expect(text(c)).toEqual([" ".repeat(10), " ".repeat(10)]);
  });

  test("every row is exactly `columns` cells wide", () => {
    const c = new BrailleCanvas(7, 3);
    c.line(0, 0, 13, 11);
    for (const row of c.cells()) expect(row).toHaveLength(7);
  });

  test("the last colour written to a cell wins", () => {
    const c = new BrailleCanvas(1, 1);
    c.set(0, 0, "red");
    c.set(1, 1, "blue");
    expect(c.cells()[0]![0]).toEqual({ ch: String.fromCharCode(0x2800 + 0x01 + 0x10), color: "blue" });
  });
});

describe("lines and fills", () => {
  test("a steep line is continuous", () => {
    const c = new BrailleCanvas(1, 4);
    c.line(0, 0, 1, 15);
    const set = (x: number, y: number) => {
      const cell = c.cells()[y >> 2]![x >> 1]!;
      const bit = [[0x01, 0x08], [0x02, 0x10], [0x04, 0x20], [0x40, 0x80]][y & 3]![x & 1]!;
      return cell.ch !== " " && ((cell.ch.charCodeAt(0) - 0x2800) & bit) !== 0;
    };
    for (let y = 0; y <= 15; y++) expect(set(0, y) || set(1, y)).toBe(true);
  });

  test("horizontal and vertical lines", () => {
    const h = new BrailleCanvas(3, 1);
    h.line(0, 0, 5, 0);
    expect(text(h)).toEqual(["⠉⠉⠉"]);
    const v = new BrailleCanvas(1, 2);
    v.line(0, 0, 0, 7);
    expect(text(v)).toEqual(["⡇", "⡇"]);
  });

  test("lines are clipped at the edges", () => {
    const c = new BrailleCanvas(2, 1);
    c.line(-4, 0, 8, 0);
    expect(text(c)).toEqual(["⠉⠉"]);
  });

  test("fillDown fills to the bottom", () => {
    const c = new BrailleCanvas(1, 2);
    c.fillDown(0, 2);
    expect(text(c)).toEqual(["⡄", "⡇"]);
  });
});

describe("runs", () => {
  test("adjacent cells with the same colour merge; blanks join the previous run", () => {
    const c = new BrailleCanvas(5, 1);
    c.line(0, 3, 3, 3, "red");
    c.set(8, 3, "blue");
    const runs = toRuns(c.cells()[0]!);
    expect(runs).toEqual([
      { text: "⣀⣀  ", color: "red" },
      { text: "⡀", color: "blue" },
    ]);
  });

  test("the overlay column renders inverse in its own run", () => {
    const c = new BrailleCanvas(4, 1);
    c.line(0, 3, 7, 3, "red");
    const runs = toRuns(c.cells()[0]!, 2);
    expect(runs).toEqual([
      { text: "⣀⣀", color: "red" },
      { text: "⣀", color: "red", inverse: true },
      { text: "⣀", color: "red" },
    ]);
    expect(runs.map((r) => r.text).join("")).toBe("⣀⣀⣀⣀");
  });
});
