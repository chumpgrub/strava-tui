import { describe, expect, test } from "vitest";
import {
  type DayPoint,
  type FitnessTrend,
  type TrendRide,
  fitnessChange,
  fitnessTrend,
  formLabel,
  methodCounts,
  periodTotals,
  pointOn,
  rampRate,
} from "../src/analysis/fitness.js";
import type { LoadMethod } from "../src/analysis/load.js";
import { dayNumber } from "../src/format.js";

const day = (iso: string) => dayNumber({ year: Number(iso.slice(0, 4)), month: Number(iso.slice(5, 7)), day: Number(iso.slice(8, 10)) });

let nextId = 1;
function ride(startDateLocal: string, load: number | null, over: Partial<TrendRide> = {}): TrendRide {
  const method: LoadMethod = load === null ? "none" : "hr";
  return {
    id: nextId++,
    name: `Ride ${nextId}`,
    startDateLocal,
    distanceM: 30_000,
    movingTimeS: 3600,
    elevationGainM: 300,
    load,
    method,
    lowConfidence: false,
    ...over,
  };
}

describe("daily load", () => {
  test("two rides in a day add up", () => {
    const t = fitnessTrend([ride("2026-11-12T07:00:00Z", 45), ride("2026-11-12T18:00:00Z", 60)], day("2026-11-14"));
    expect(pointOn(t, day("2026-11-12"))!.load).toBe(105);
    expect(pointOn(t, day("2026-11-12"))!.rides.map((r) => r.load)).toEqual([45, 60]);
  });

  test("a 23:30 local ride counts toward its local date", () => {
    const t = fitnessTrend([ride("2026-11-12T23:30:00Z", 50)], day("2026-11-14"));
    expect(pointOn(t, day("2026-11-12"))!.load).toBe(50);
    expect(pointOn(t, day("2026-11-13"))!.load).toBe(0);
  });

  test("a rest day has no load; a ride with no load counts as zero", () => {
    const t = fitnessTrend([ride("2026-11-12T07:00:00Z", 45), ride("2026-11-14T07:00:00Z", null)], day("2026-11-14"));
    expect(t.days.map((d) => d.load)).toEqual([45, 0, 0]);
    expect(t.days[2]!.rides).toHaveLength(1);
  });

  test("days run from the first ride to today", () => {
    const t = fitnessTrend([ride("2026-11-10T07:00:00Z", 45)], day("2026-11-28"));
    expect(t.firstDay).toBe(day("2026-11-10"));
    expect(t.days).toHaveLength(19);
    expect(t.days.at(-1)!.day).toBe(day("2026-11-28"));
  });

  test("no rides: no days", () => {
    expect(fitnessTrend([], day("2026-11-28"))).toMatchObject({ days: [], firstDay: null });
  });
});

describe("CTL, ATL and TSB", () => {
  test("first ride of 100", () => {
    const t = fitnessTrend([ride("2026-11-12T07:00:00Z", 100)], day("2026-11-13"));
    const [d0, d1] = t.days as [DayPoint, DayPoint];
    expect(d0.ctl).toBeCloseTo(2.38, 2);
    expect(d0.atl).toBeCloseTo(14.29, 2);
    expect(d0.tsb).toBe(0);
    expect(d1.tsb).toBeCloseTo(-11.9, 2);
  });

  test("200 days at 50 settle near 50, form near 0", () => {
    const start = day("2026-01-01");
    const rides = Array.from({ length: 200 }, (_, i) => {
      const d = new Date((start + i) * 86_400_000).toISOString().slice(0, 10);
      return ride(`${d}T07:00:00Z`, 50);
    });
    const t = fitnessTrend(rides, start + 199);
    const last = t.days.at(-1)!;
    expect(Math.abs(last.ctl - 50)).toBeLessThan(1);
    expect(Math.abs(last.atl - 50)).toBeLessThan(1);
    expect(Math.abs(last.tsb)).toBeLessThan(1);
  });

  test("a changed load moves that day and every later one", () => {
    const a = ride("2026-11-12T07:00:00Z", 110);
    const before = fitnessTrend([a], day("2026-11-20"));
    const after = fitnessTrend([{ ...a, load: 96 }], day("2026-11-20"));
    expect(pointOn(after, day("2026-11-12"))!.load).toBe(96);
    for (let i = 0; i < after.days.length; i++) expect(after.days[i]!.ctl).toBeLessThan(before.days[i]!.ctl);
  });
});

describe("form label", () => {
  test.each([
    [-18, "Optimal"],
    [5, "Neutral"],
    [-10, "Neutral"],
    [5.01, "Fresh"],
    [-10.01, "Optimal"],
    [-30, "Optimal"],
    [-34, "Overreaching"],
  ])("TSB %d is %s", (tsb, label) => expect(formLabel(tsb)).toBe(label));
});

describe("fitness change and ramp rate", () => {
  /** A synthetic trend whose CTL is given per day, ending today. */
  function trend(ctls: number[]): FitnessTrend {
    const today = 20_000;
    const firstDay = today - ctls.length + 1;
    return {
      days: ctls.map((ctl, i) => ({ day: firstDay + i, load: 0, ctl, atl: 0, tsb: 0, rides: [] })),
      firstDay,
      today,
    };
  }

  test("54 today, 51 seven days ago, 46 twenty-eight days ago", () => {
    const ctls = Array<number>(29).fill(50);
    ctls[0] = 46;
    ctls[28 - 7] = 51;
    ctls[28] = 54;
    const t = trend(ctls);
    expect(fitnessChange(t)).toBeCloseTo(3);
    expect(rampRate(t)).toBeCloseTo(2.0);
  });

  test("missing history counts as 0", () => {
    const t = trend([10, 12, 14]);
    expect(fitnessChange(t)).toBe(14);
    expect(rampRate(t)).toBe(3.5);
  });
});

describe("period totals", () => {
  test("a week with three rides", () => {
    // Mon 9 – Sun 15 Nov 2026
    const rides = [
      ride("2026-11-09T07:00:00Z", 70, { distanceM: 40_000 }),
      ride("2026-11-11T07:00:00Z", 40, { distanceM: 25_000 }),
      ride("2026-11-15T07:00:00Z", 110, { distanceM: 60_000 }),
      ride("2026-11-16T07:00:00Z", 999, { distanceM: 1 }),
    ];
    const weeks = periodTotals(rides, [day("2026-11-02"), day("2026-11-22")], "week");
    expect(weeks.map((w) => w.start)).toEqual([day("2026-11-16"), day("2026-11-09"), day("2026-11-02")]);
    expect(weeks[1]).toMatchObject({ rides: 3, distanceM: 125_000, load: 220 });
    expect(weeks[2]).toMatchObject({ rides: 0, load: 0 });
  });

  test("an empty August is listed with zeros, months newest first", () => {
    const rides = [ride("2026-07-20T07:00:00Z", 50), ride("2026-09-02T07:00:00Z", 60)];
    const months = periodTotals(rides, [day("2026-07-15"), day("2026-09-10")], "month");
    expect(months.map((m) => m.start)).toEqual([day("2026-09-01"), day("2026-08-01"), day("2026-07-01")]);
    expect(months[1]).toEqual({ start: day("2026-08-01"), rides: 0, distanceM: 0, movingTimeS: 0, elevationGainM: 0, load: 0 });
    expect(months[0]!.load).toBe(60);
  });

  test("the current period includes today", () => {
    const today = day("2026-11-28");
    const weeks = periodTotals([ride("2026-11-28T07:00:00Z", 30)], [today - 41, today], "week");
    expect(weeks[0]).toMatchObject({ start: day("2026-11-23"), rides: 1 });
  });

  test("December rolls over to January", () => {
    const months = periodTotals([], [day("2025-12-10"), day("2026-01-05")], "month");
    expect(months.map((m) => m.start)).toEqual([day("2026-01-01"), day("2025-12-01")]);
  });
});

describe("method counts", () => {
  test("4 power, 6 heart rate, 2 estimated, 0 none", () => {
    const d = "2026-11-10T07:00:00Z";
    const rides = [
      ...Array.from({ length: 4 }, () => ride(d, 60, { method: "power" })),
      ...Array.from({ length: 6 }, () => ride(d, 50, { method: "hr" })),
      ...Array.from({ length: 2 }, () => ride(d, 110, { method: "estimate", lowConfidence: true })),
      ride("2026-01-01T07:00:00Z", null), // outside the range
    ];
    expect(methodCounts(rides, [day("2026-11-01"), day("2026-11-28")])).toEqual({
      power: 4,
      hr: 6,
      estimate: 2,
      none: 0,
      lowConfidence: 2,
    });
  });
});
