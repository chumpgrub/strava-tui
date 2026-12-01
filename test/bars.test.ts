import { describe, expect, test } from "vitest";
import { MAX_BAR_WIDTH, barCells, barMiddle, barWidth } from "../src/render/bars.js";
import { rowText } from "../src/render/braille.js";

describe("barCells", () => {
  test("heights 1, 8, 9 and 16 in two rows", () => {
    const cells = barCells([1, 8, 9, 16], 2);
    expect(cells.map(rowText)).toEqual(["    ▁ █", "▁ █ █ █"]);
  });

  test("a blank column between bars, 2n − 1 wide", () => {
    const cells = barCells([16, 16, 16], 2);
    expect(cells.every((r) => r.length === 5)).toBe(true);
    expect(cells.every((r) => r[1]!.ch === " " && r[3]!.ch === " ")).toBe(true);
  });

  test("colours go to the right bar's cells", () => {
    const cells = barCells([16, 4], 2, ["red", undefined]);
    expect(cells[0]![0]).toEqual({ ch: "█", color: "red" });
    expect(cells[1]![0]).toEqual({ ch: "█", color: "red" });
    expect(cells[1]![2]!.color).toBeUndefined();
  });

  test("a full height is full blocks all the way up", () => {
    expect(barCells([24], 3).map(rowText)).toEqual(["█", "█", "█"]);
  });

  test("no bars gives empty rows", () => {
    expect(barCells([], 2)).toEqual([[], []]);
  });

  test("wide bars fill every column of the bar, with one gap column between", () => {
    const cells = barCells([16, 4], 2, ["red", undefined], 3);
    expect(cells.map(rowText)).toEqual(["███    ", "███ ▄▄▄"]);
    expect(cells[0]!.slice(0, 3).every((c) => c.color === "red")).toBe(true);
    expect(cells[1]![4]!.color).toBeUndefined();
  });
});

describe("barWidth", () => {
  test("as wide as fits, up to the cap", () => {
    expect(barWidth(3, 87)).toBe(MAX_BAR_WIDTH);
    expect(barWidth(20, 87)).toBe(3);
    expect(barWidth(44, 87)).toBe(1);
  });

  test("never narrower than one column", () => {
    expect(barWidth(200, 87)).toBe(1);
  });

  test("the bars and gaps fit the columns", () => {
    for (let n = 1; n <= 44; n++) {
      const w = barWidth(n, 87);
      expect(n * (w + 1) - 1).toBeLessThanOrEqual(87);
    }
  });

  test("markers go in the middle column, left of middle for even widths", () => {
    expect(barMiddle(0, 1)).toBe(0);
    expect(barMiddle(2, 3)).toBe(9);
    expect(barMiddle(1, 8)).toBe(12);
  });
});
