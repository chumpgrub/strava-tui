import { describe, expect, test } from "vitest";
import type { FeedRide } from "../src/db/repo.js";
import { COLUMNS, layoutColumns, layoutWidth, rideCells } from "../src/feed/columns.js";
import { applyFilters, DEFAULT_FILTERS, describeFilters, isIndoor, isValidDate, type Filters } from "../src/feed/filter.js";
import { fuzzyMatch } from "../src/feed/fuzzy.js";
import { sparkline, weeklyDistance } from "../src/feed/weekly.js";
import { distance, duration, elevation, rideDate, speed } from "../src/format.js";

// Local noon, so date maths doesn't depend on the test machine's timezone.
const NOW = new Date(2026, 10, 28, 12, 0, 0); // Sat 28 Nov 2026

function ride(over: Partial<FeedRide> = {}): FeedRide {
  return {
    id: 1,
    sportType: "Ride",
    name: "Morning Loop",
    startDateUtc: "2026-11-27T08:00:00Z",
    startDateLocal: "2026-11-27T08:00:00Z",
    distanceM: 40_000,
    movingTimeS: 5400,
    elevationGainM: 500,
    avgSpeedMps: 7.4,
    avgHr: 142,
    avgWatts: 180,
    trainer: false,
    gearId: "b1",
    prCount: 2,
    sufferScore: 55,
    ...over,
  };
}

const ctx = { now: NOW, units: "metric" as const, knownGear: new Set(["b1"]) };

describe("format", () => {
  test("imperial and metric units", () => {
    expect(distance(40_234, "imperial")).toBe("25.0 mi");
    expect(elevation(610, "imperial")).toBe("2,001 ft");
    expect(distance(40_234, "metric")).toBe("40.2 km");
    expect(elevation(1234.4, "metric")).toBe("1,234 m");
    expect(speed(10, "metric")).toBe("36.0 km/h");
    expect(speed(10, "imperial")).toBe("22.4 mph");
  });

  test("durations", () => {
    expect(duration(1805)).toBe("30:05");
    expect(duration(3600 * 2 + 65)).toBe("2:01:05");
    expect(duration(59)).toBe("0:59");
  });

  test("ride dates: weekday this year, year for older rides", () => {
    expect(rideDate("2026-11-24T07:00:00Z", NOW)).toBe("Tue 24 Nov");
    expect(rideDate("2025-11-24T07:00:00Z", NOW)).toBe("24 Nov 2025");
    // local components are used as-is: no timezone shift on a late ride
    expect(rideDate("2026-11-24T23:30:00Z", NOW)).toBe("Tue 24 Nov");
  });
});

describe("fuzzy search", () => {
  test("subsequence, case-insensitive", () => {
    expect(fuzzyMatch("mrnloop", "Morning Loop")).toBe(true);
    expect(fuzzyMatch("mrnloop", "Evening Ride")).toBe(false);
    expect(fuzzyMatch("MORN", "morning")).toBe(true);
    expect(fuzzyMatch("", "anything")).toBe(true);
  });
});

describe("filters", () => {
  const rides = [
    ride({ id: 1, name: "Gran Fondo", distanceM: 120_000 }),
    ride({ id: 2, name: "Zwift Grand Tour", sportType: "VirtualRide", trainer: false, gearId: null }),
    ride({ id: 3, name: "Trainer spin", trainer: true, gearId: "zzz" }),
    ride({ id: 4, name: "Granola run", distanceM: 20_000, startDateLocal: "2026-06-01T08:00:00Z" }),
    ride({ id: 5, name: "Old ride", startDateLocal: "2025-12-31T08:00:00Z" }),
  ];
  const ids = (f: Partial<Filters>, search = "") =>
    applyFilters(rides, { ...DEFAULT_FILTERS, ...f }, search, ctx).map((r) => r.id);

  test("indoor means VirtualRide or trainer", () => {
    expect(isIndoor(rides[1]!)).toBe(true);
    expect(isIndoor(rides[2]!)).toBe(true);
    expect(isIndoor(rides[0]!)).toBe(false);
    expect(ids({ env: "indoor" })).toEqual([2, 3]);
    expect(ids({ env: "outdoor" })).toEqual([1, 4, 5]);
  });

  test("combined with search and minimum distance", () => {
    expect(ids({ env: "outdoor", minDistance: 50 }, "gran")).toEqual([1]);
    expect(ids({ minDistance: 12.5 }, "")).toEqual([1, 2, 3, 4, 5]);
  });

  test("date presets and custom range", () => {
    expect(ids({ date: "30d" })).toEqual([1, 2, 3]);
    expect(ids({ date: "year" })).toEqual([1, 2, 3, 4]);
    expect(ids({ date: "custom", from: "2025-12-01", to: "2026-06-30" })).toEqual([4, 5]);
  });

  test("bike filters: named, unknown, none", () => {
    expect(ids({ bike: { kind: "gear", id: "b1" } })).toEqual([1, 4, 5]);
    expect(ids({ bike: { kind: "unknown" } })).toEqual([3]);
    expect(ids({ bike: { kind: "none" } })).toEqual([2]);
  });

  test("invalid custom dates", () => {
    expect(isValidDate("2026-13-01")).toBe(false);
    expect(isValidDate("2026-02-30")).toBe(false);
    expect(isValidDate("2026-2-3")).toBe(false);
    expect(isValidDate("2026-02-28")).toBe(true);
  });

  test("summary", () => {
    expect(describeFilters({ ...DEFAULT_FILTERS, env: "indoor", date: "30d", minDistance: 50 }, "metric", () => "")).toBe(
      "indoor · last 30 days · ≥ 50 km",
    );
  });
});

describe("weekly sparkline", () => {
  test("12 Monday weeks, gap week lowest, current week last", () => {
    // NOW is Sat 28 Nov; the current week starts Mon 23 Nov
    const rides = [
      ride({ startDateLocal: "2026-11-23T08:00:00Z", distanceM: 50_000 }),
      ride({ startDateLocal: "2026-11-22T08:00:00Z", distanceM: 100_000 }), // Sunday: previous week
      ride({ startDateLocal: "2026-09-07T08:00:00Z", distanceM: 25_000 }), // week 1 of 12 (Mon 7 Sep)
      ride({ startDateLocal: "2026-09-06T08:00:00Z", distanceM: 999_000 }), // outside the 12 weeks
    ];
    const w = weeklyDistance(rides, NOW);
    expect(w.weeks).toHaveLength(12);
    expect(w.weeks[11]).toBe(50_000);
    expect(w.weeks[10]).toBe(100_000);
    expect(w.weeks[0]).toBe(25_000);
    expect(w.thisWeek).toBe(50_000);
    expect(w.average).toBeCloseTo(175_000 / 12);
    const line = sparkline(w.weeks);
    expect(line).toHaveLength(12);
    expect(line[4]).toBe("▁");
    expect(line[10]).toBe("█");
  });
});

describe("column layout", () => {
  const width = layoutWidth;

  test("narrow terminal keeps date, icon, name and distance without overflow", () => {
    const l = layoutColumns(58);
    const ids = l.columns.map((c) => c.id);
    expect(ids).toEqual(expect.arrayContaining(["date", "icon", "name", "distance"]));
    expect(ids).not.toContain("effort");
    expect(width(l)).toBeLessThanOrEqual(58);
  });

  test("columns drop in order and come back when wide", () => {
    expect(layoutColumns(160).columns).toHaveLength(COLUMNS.length);
    const at80 = layoutColumns(78).columns.map((c) => c.id);
    expect(at80).not.toContain("effort");
    expect(width(layoutColumns(78))).toBeLessThanOrEqual(78);
    const tiny = layoutColumns(30).columns.map((c) => c.id);
    expect(tiny).toEqual(["date", "icon", "name", "distance"]);
  });

  test("cells: missing values muted, outdoor power blank, zero PRs blank", () => {
    const outdoor = rideCells(ride({ avgHr: null, prCount: 0 }), "metric", NOW);
    expect(outdoor.power).toEqual({ text: "" });
    expect(outdoor.hr).toEqual({ text: "—", muted: true });
    expect(outdoor.pr).toEqual({ text: "" });
    const indoor = rideCells(ride({ sportType: "VirtualRide", avgWatts: 212 }), "metric", NOW);
    expect(indoor.icon.text).toBe("🏠");
    expect(indoor.power.text).toBe("212 W");
  });
});
