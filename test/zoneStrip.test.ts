import { describe, expect, it } from "vitest";
import { zoneShares, zoneStripWidths } from "../src/components/ZoneStrip.js";

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

describe("zoneStripWidths", () => {
  it("splits the width in proportion to the time", () => {
    expect(zoneStripWidths([10, 30, 40, 20, 0], 100)).toEqual([10, 30, 40, 20, 0]);
  });

  it("gives leftover cells to the largest remainders, summing to the width", () => {
    const w = zoneStripWidths([1, 1, 1], 10);
    expect(sum(w)).toBe(10);
    expect(w).toEqual([4, 3, 3]);
    expect(sum(zoneStripWidths([480, 1860, 2280, 1140, 240], 73))).toBe(73);
  });

  it("gives any zone with time at least one cell, taken from the widest", () => {
    const w = zoneStripWidths([1, 1000, 0, 1, 1], 20);
    expect(w).toEqual([1, 17, 0, 1, 1]);
    expect(sum(w)).toBe(20);
  });

  it("is all zeros without time", () => {
    expect(zoneStripWidths([0, 0, 0], 30)).toEqual([0, 0, 0]);
  });
});

describe("zoneShares", () => {
  it("labels each zone with its rounded share", () => {
    expect(zoneShares([8, 31, 38, 19, 4])).toEqual(["Z1 8%", "Z2 31%", "Z3 38%", "Z4 19%", "Z5 4%"]);
  });
});
