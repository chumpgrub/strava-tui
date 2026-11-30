import { describe, expect, test } from "vitest";
import { fitnessTrend } from "../src/analysis/fitness.js";
import { dayNumber } from "../src/format.js";
import { columnOf, moveByColumns } from "../src/screens/RideDetail/chartData.js";
import {
  cursorForRange,
  dateTicks,
  dayAxis,
  moveCursor,
  rangeDays,
  readoutFor,
  signed,
} from "../src/screens/Fitness/fitnessData.js";

const day = (iso: string) => dayNumber({ year: Number(iso.slice(0, 4)), month: Number(iso.slice(5, 7)), day: Number(iso.slice(8, 10)) });
const TODAY = day("2026-11-28");

describe("ranges", () => {
  test("6 weeks, 3 months and 1 year end today", () => {
    for (const [key, n] of [["6w", 42], ["3m", 91], ["1y", 365]] as const) {
      const [from, to] = rangeDays(key, TODAY, day("2020-01-01"));
      expect(to).toBe(TODAY);
      expect(to - from + 1).toBe(n);
      expect(dayAxis([from, to]).x).toHaveLength(n);
    }
  });

  test("all starts at the first ride", () => {
    expect(rangeDays("all", TODAY, day("2024-03-05"))).toEqual([day("2024-03-05"), TODAY]);
    expect(rangeDays("all", TODAY, null)).toEqual([TODAY, TODAY]);
  });

  test("the cursor keeps its date inside the new range, else moves to today", () => {
    expect(cursorForRange(day("2026-11-01"), rangeDays("6w", TODAY, null), TODAY)).toBe(day("2026-11-01"));
    expect(cursorForRange(day("2026-09-01"), rangeDays("6w", TODAY, null), TODAY)).toBe(TODAY);
  });
});

describe("cursor", () => {
  test("steps match moveByColumns, and stop at both ends", () => {
    for (const key of ["6w", "3m", "1y"] as const) {
      const ax = dayAxis(rangeDays(key, TODAY, null));
      for (const plotColumns of [30, 60, 111]) {
        let d = ax.range[0];
        let i = 0;
        for (let step = 0; step < 200; step++) {
          const next = moveCursor(ax, d, 1, plotColumns);
          const ni = moveByColumns(ax, i, 1, plotColumns);
          expect(next).toBe(ax.x[ni]);
          d = next;
          i = ni;
        }
        // the first day of the last column (which holds today)
        expect(columnOf(ax, d - ax.range[0], plotColumns)).toBe(columnOf(ax, ax.x.length - 1, plotColumns));
        expect(moveCursor(ax, TODAY, 1, plotColumns)).toBe(TODAY);
        expect(moveCursor(ax, ax.range[0], -1, plotColumns)).toBe(ax.range[0]);
        expect(moveCursor(ax, TODAY, -10, plotColumns)).toBe(ax.x[moveByColumns(ax, ax.x.length - 1, -10, plotColumns)]);
      }
    }
  });
});

describe("date ticks", () => {
  test("6 weeks in 100 columns: day and month labels", () => {
    const ticks = dateTicks(rangeDays("6w", TODAY, null), 100);
    expect(ticks.length).toBeGreaterThan(3);
    expect(ticks.every((t) => /^\d{1,2} [A-Z][a-z]{2}$/.test(t.label))).toBe(true);
  });

  test("1 year: month names", () => {
    const ticks = dateTicks(rangeDays("1y", TODAY, null), 100);
    expect(ticks.every((t) => /^[A-Z][a-z]{2}$/.test(t.label))).toBe(true);
  });

  test("many years: years", () => {
    const ticks = dateTicks([day("2012-01-01"), TODAY], 60);
    expect(ticks.every((t) => /^\d{4}$/.test(t.label))).toBe(true);
  });

  test("labels never overlap or run off the edge", () => {
    for (const cols of [20, 41, 77, 150]) {
      for (const range of [rangeDays("6w", TODAY, null), rangeDays("3m", TODAY, null), rangeDays("1y", TODAY, null)]) {
        const ticks = dateTicks(range, cols);
        ticks.forEach((t, i) => {
          expect(t.col + t.label.length).toBeLessThanOrEqual(cols);
          if (i > 0) expect(t.col).toBeGreaterThan(ticks[i - 1]!.col + ticks[i - 1]!.label.length);
        });
      }
    }
  });
});

describe("readout", () => {
  const ride = (id: number, name: string, load: number | null, method: "power" | "hr" | "estimate" | "none", startDateLocal: string) => ({
    id,
    name,
    startDateLocal,
    distanceM: 1,
    movingTimeS: 1,
    elevationGainM: 0,
    load,
    method,
    lowConfidence: method === "estimate",
  });
  const trend = fitnessTrend(
    [
      ride(1, "Hilly Loop", 45, "hr", "2026-11-12T07:00:00Z"),
      ride(2, "Zwift Climb", 60, "power", "2026-11-12T18:00:00Z"),
      ride(3, "Commute", 110, "estimate", "2026-11-14T07:00:00Z"),
      ride(4, "Walk the bike", null, "none", "2026-11-15T07:00:00Z"),
    ],
    TODAY,
  );

  test("a day with two rides", () => {
    const r = readoutFor(trend, day("2026-11-12"));
    expect(r.date).toBe("Thu 12 Nov");
    expect(readoutFor(trend, day("2025-11-12")).date).toBe("Wed 12 Nov 2025");
    expect(r.load).toBe(105);
    expect(r.rides).toEqual([
      { name: "Hilly Loop", value: "45 (HR)" },
      { name: "Zwift Climb", value: "60 (power)" },
    ]);
    expect(r.point!.ctl).toBeGreaterThan(0);
  });

  test("an estimated ride, a ride with no load, a rest day, before the first ride", () => {
    expect(readoutFor(trend, day("2026-11-14")).rides).toEqual([{ name: "Commute", value: "110 (estimated)" }]);
    expect(readoutFor(trend, day("2026-11-15")).rides).toEqual([{ name: "Walk the bike", value: "no load" }]);
    expect(readoutFor(trend, day("2026-11-13")).rest).toBe(true);
    expect(readoutFor(trend, day("2026-11-01")).point).toBeNull();
  });

  test("signed numbers", () => {
    expect(signed(-7.2)).toBe("−7");
    expect(signed(-0.2)).toBe("0");
    expect(signed(3, { plus: true })).toBe("+3");
    expect(signed(2, { plus: true, decimals: 1 })).toBe("+2.0");
  });
});
