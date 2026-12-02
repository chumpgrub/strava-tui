import { describe, expect, test } from "vitest";
import type { FeedRide } from "../src/db/repo.js";
import { COLUMNS, effectiveCursor, layoutColumns, layoutWidth, rideCells, sortableColumns } from "../src/feed/columns.js";
import { typeOptions } from "../src/components/FilterPanel.js";
import { applyFilters, DEFAULT_FILTERS, describeFilters, isIndoor, isValidDate, type Filters } from "../src/feed/filter.js";
import { fuzzyMatch } from "../src/feed/fuzzy.js";
import { feedLayout } from "../src/feed/layout.js";
import { DEFAULT_SORT, firstDirection, isDefaultSort, nextSort, sortRides } from "../src/feed/sort.js";
import { peakLabel, statsLine, weekHeights } from "../src/components/WeeklyChart.js";
import { monthTicks, sparkline, vsAverage, weeklyDistance, type WeeklyTotals } from "../src/feed/weekly.js";
import { dayNumber, distance, duration, elevation, fromDayNumber, rideDate, speed } from "../src/format.js";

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
    kilojoules: null,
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
    expect(ids({ type: "indoor" })).toEqual([2, 3]);
    expect(ids({ type: "outdoor" })).toEqual([1, 4, 5]);
  });

  test("combined with search and minimum distance", () => {
    expect(ids({ type: "outdoor", minDistance: 50 }, "gran")).toEqual([1]);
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
    expect(describeFilters({ ...DEFAULT_FILTERS, type: "indoor", date: "30d", minDistance: 50 }, "metric", () => "")).toBe(
      "indoor · last 30 days · ≥ 50 km",
    );
    expect(describeFilters({ ...DEFAULT_FILTERS, type: "mtb", date: "90d" }, "metric", () => "")).toBe("mtb · last 90 days");
    expect(describeFilters({ ...DEFAULT_FILTERS, type: "ebike" }, "metric", () => "")).toBe("e-bike");
  });
});

describe("type filter", () => {
  const rides = [
    ride({ id: 1, sportType: "Ride" }),
    ride({ id: 2, sportType: "MountainBikeRide" }),
    ride({ id: 3, sportType: "Ride", trainer: true }),
    ride({ id: 4, sportType: "GravelRide" }),
    ride({ id: 5, sportType: "VirtualRide" }),
    ride({ id: 6, sportType: "MountainBikeRide" }),
    ride({ id: 7, sportType: "EBikeRide" }),
  ];
  const ids = (f: Partial<Filters>) => applyFilters(rides, { ...DEFAULT_FILTERS, ...f }, "", ctx).map((r) => r.id);
  const labels = (rs: Parameters<typeof typeOptions>[0], current: Filters["type"] = "all") =>
    typeOptions(rs, current).map((o) => o.label);

  test("mtb lists only outdoor MountainBikeRide rides", () => {
    expect(ids({ type: "mtb" })).toEqual([2, 6]);
  });

  test("road excludes a trainer Ride, which is listed under indoor", () => {
    expect(ids({ type: "road" })).toEqual([1]);
    expect(ids({ type: "indoor" })).toEqual([3, 5]);
  });

  test("outdoor still lists every non-indoor type", () => {
    expect(ids({ type: "outdoor" })).toEqual([1, 2, 4, 6, 7]);
    expect(ids({ type: "all" })).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });

  test("panel offers all, indoor, outdoor, then the outdoor types present, in order", () => {
    const cache = [ride({ sportType: "MountainBikeRide" }), ride({ sportType: "VirtualRide" }), ride({ sportType: "Ride" })];
    expect(labels(cache)).toEqual(["all", "indoor", "outdoor", "road", "mtb"]);
  });

  test("an applied type with no rides left is still offered", () => {
    expect(labels([ride({ sportType: "Ride" })], "gravel")).toEqual(["all", "indoor", "outdoor", "road", "gravel"]);
  });

  test("a cache of only trainer Rides offers no road", () => {
    expect(labels([ride({ trainer: true }), ride({ id: 2, trainer: true })])).toEqual(["all", "indoor", "outdoor"]);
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

  test("this week's rides and moving time, and the first Monday", () => {
    const w = weeklyDistance(
      [
        ride({ startDateLocal: "2026-11-23T08:00:00Z", movingTimeS: 3600 }),
        ride({ startDateLocal: "2026-11-28T08:00:00Z", movingTimeS: 1800 }),
        ride({ startDateLocal: "2026-11-22T08:00:00Z", movingTimeS: 9999 }), // last week
      ],
      NOW,
    );
    expect(w.thisWeekRides).toBe(2);
    expect(w.thisWeekTimeS).toBe(5400);
    expect(fromDayNumber(w.firstMonday)).toEqual({ year: 2026, month: 9, day: 7 });
  });
});

describe("feedLayout", () => {
  test("full band with up to 5 bar rows, then fewer, keeping 10 table rows", () => {
    expect(feedLayout(40, 0)).toEqual({ step: "full", barRows: 5, tableRows: 22 });
    expect(feedLayout(30, 0)).toEqual({ step: "full", barRows: 5, tableRows: 12 });
    expect(feedLayout(27, 0)).toEqual({ step: "full", barRows: 4, tableRows: 10 });
    expect(feedLayout(26, 0)).toEqual({ step: "full", barRows: 3, tableRows: 10 });
  });

  test("compact band, then the flat sparkline line", () => {
    expect(feedLayout(25, 0)).toEqual({ step: "compact", barRows: 2, tableRows: 11 });
    expect(feedLayout(24, 0)).toEqual({ step: "compact", barRows: 2, tableRows: 10 });
    expect(feedLayout(23, 0)).toEqual({ step: "flat", barRows: 0, tableRows: 16 });
    expect(feedLayout(20, 0)).toEqual({ step: "flat", barRows: 0, tableRows: 13 });
  });

  test("the summary line and search box count against the table", () => {
    expect(feedLayout(40, 2)).toEqual({ step: "full", barRows: 5, tableRows: 20 });
    expect(feedLayout(25, 1)).toEqual({ step: "compact", barRows: 2, tableRows: 10 });
    expect(feedLayout(24, 2)).toEqual({ step: "flat", barRows: 0, tableRows: 15 });
  });
});

describe("weekly band", () => {
  const totals = (over: Partial<WeeklyTotals>): WeeklyTotals => ({
    weeks: [],
    firstMonday: 0,
    thisWeek: 0,
    thisWeekRides: 0,
    thisWeekTimeS: 0,
    average: 0,
    ...over,
  });

  test("stats line", () => {
    const t = totals({ thisWeek: 84_200, thisWeekRides: 2, thisWeekTimeS: 15_150, average: 142_000 });
    expect(statsLine(t, "metric")).toBe("this week 84.2 km · 2 rides · 4:12:30 · ▼ 41% vs avg · avg 142.0 km/wk");
  });

  test("stats line with no rides this week, one ride, level and no average", () => {
    expect(statsLine(totals({ average: 100_000 }), "metric")).toBe("this week 0.0 km · 0 rides · ▼ 100% vs avg · avg 100.0 km/wk");
    expect(statsLine(totals({ thisWeek: 100_000, thisWeekRides: 1, thisWeekTimeS: 1805, average: 100_000 }), "metric")).toBe(
      "this week 100.0 km · 1 ride · 30:05 · ±0% vs avg · avg 100.0 km/wk",
    );
    expect(statsLine(totals({}), "imperial")).toBe("this week 0.0 mi · 0 rides · avg 0.0 mi/wk");
  });

  test("peak label: centred over the tallest bar, latest week wins a tie, kept inside the plot", () => {
    // bar 2 of width 3 spans columns 8–10, middle 9; "74 mi" (5 wide) centres at 7
    expect(peakLabel([0, 50_000, 119_091], 3, 50, "imperial")).toEqual({ col: 7, text: "74 mi" });
    expect(peakLabel([100_000, 100_000, 0], 3, 50, "metric")).toEqual({ col: 3, text: "100 km" });
    expect(peakLabel([0, 0, 100_000], 1, 5, "metric")).toEqual({ col: 0, text: "100 km" }); // clamped at both ends
    expect(peakLabel([10_000, 0, 0, 0, 0, 0, 0, 100_000], 3, 32, "metric")).toEqual({ col: 26, text: "100 km" });
    expect(peakLabel([0, 0], 3, 50, "metric")).toBeNull();
  });

  test("bar heights: largest fills, empty week draws nothing, small weeks still show", () => {
    expect(weekHeights([0, 100, 50, 0.1], 5)).toEqual([0, 40, 20, 1]);
    expect(weekHeights([0, 0], 5)).toEqual([0, 0]);
  });
});

describe("vsAverage", () => {
  test("above, below, level and a zero average", () => {
    expect(vsAverage({ thisWeek: 112, average: 100 })).toBe(12);
    expect(vsAverage({ thisWeek: 84.2, average: 142 })).toBe(-41);
    expect(vsAverage({ thisWeek: 0, average: 100 })).toBe(-100);
    expect(vsAverage({ thisWeek: 100.2, average: 100 })).toBe(0);
    expect(vsAverage({ thisWeek: 50, average: 0 })).toBeNull();
  });
});

describe("monthTicks", () => {
  const sep7 = dayNumber({ year: 2026, month: 9, day: 7 });

  test("first bar gets its month, later bars the month whose 1st they hold", () => {
    // Weeks from Mon 7 Sep: 28 Sep holds 1 Oct (bar 3), 26 Oct holds 1 Nov (bar 7)
    expect(monthTicks(sep7, 12, 3)).toEqual([
      { col: 0, label: "Sep" },
      { col: 12, label: "Oct" },
      { col: 28, label: "Nov" },
    ]);
  });

  test("a label that would touch the previous one is left out", () => {
    // Mon 24 Aug is bar 0 (Aug); bar 1 (Mon 31 Aug) holds 1 Sep, 2 columns along
    const aug24 = dayNumber({ year: 2026, month: 8, day: 24 });
    expect(monthTicks(aug24, 6, 1)).toEqual([
      { col: 0, label: "Aug" },
      { col: 10, label: "Oct" },
    ]);
  });
});

describe("column layout", () => {
  const width = layoutWidth;

  test("narrow terminal keeps date, name and distance without type, and doesn't overflow", () => {
    const l = layoutColumns(58);
    const ids = l.columns.map((c) => c.id);
    expect(ids).toEqual(expect.arrayContaining(["date", "name", "distance"]));
    expect(ids).not.toContain("type");
    expect(ids).not.toContain("effort");
    expect(width(l)).toBeLessThanOrEqual(58);
  });

  test("columns drop in order and come back when wide", () => {
    expect(layoutColumns(160).columns).toHaveLength(COLUMNS.length);
    const at80 = layoutColumns(78).columns.map((c) => c.id);
    expect(at80).not.toContain("effort");
    expect(width(layoutColumns(78))).toBeLessThanOrEqual(78);
    const tiny = layoutColumns(30).columns.map((c) => c.id);
    expect(tiny).toEqual(["date", "name", "distance"]);
  });

  test("type is dropped first: just short of every column keeps RE", () => {
    const full = layoutWidth(layoutColumns(500));
    const fits = full - (layoutColumns(500).nameWidth - 10); // every column, name at its minimum
    expect(layoutColumns(fits).columns).toHaveLength(COLUMNS.length);
    const ids = layoutColumns(fits - 1).columns.map((c) => c.id);
    expect(ids).not.toContain("type");
    expect(ids).toContain("effort");
  });

  test("type cells: indoor, the outdoor label, or a muted dash", () => {
    const type = (over: Partial<FeedRide>) => rideCells(ride(over), "metric", NOW).type;
    expect(type({ sportType: "VirtualRide" })).toEqual({ text: "indoor" });
    expect(type({ sportType: "Ride", trainer: true })).toEqual({ text: "indoor" });
    expect(type({ sportType: "MountainBikeRide" })).toEqual({ text: "mtb" });
    expect(type({ sportType: "EBikeRide" })).toEqual({ text: "e-bike" });
    expect(type({ sportType: "HandCycle" })).toEqual({ text: "—", muted: true });
  });

  test("cells: missing values muted, outdoor power blank, zero PRs blank", () => {
    const outdoor = rideCells(ride({ avgHr: null, prCount: 0 }), "metric", NOW);
    expect(outdoor.power).toEqual({ text: "" });
    expect(outdoor.hr).toEqual({ text: "—", muted: true });
    expect(outdoor.pr).toEqual({ text: "" });
    const indoor = rideCells(ride({ sportType: "VirtualRide", avgWatts: 212 }), "metric", NOW);
    expect(indoor.type.text).toBe("indoor");
    expect(indoor.power.text).toBe("212 W");
  });
});

describe("sorting", () => {
  // Newest first by id: ride N started N days before the 27th.
  const day = (n: number) => `2026-11-${String(27 - n).padStart(2, "0")}T08:00:00Z`;
  const at = (id: number, over: Partial<FeedRide> = {}) => ride({ id, startDateUtc: day(id), startDateLocal: day(id), ...over });
  const ids = (rs: readonly FeedRide[]) => rs.map((r) => r.id);

  test("the default sort is the repository's order: newest first, then highest id", () => {
    const sameStart = "2026-11-01T08:00:00Z";
    const rides = [at(3), at(1), ride({ id: 7, startDateUtc: sameStart }), ride({ id: 9, startDateUtc: sameStart }), at(2)];
    expect(isDefaultSort(DEFAULT_SORT)).toBe(true);
    expect(ids(sortRides(rides, DEFAULT_SORT))).toEqual([1, 2, 3, 9, 7]);
  });

  test("elevation descending, then ascending", () => {
    const rides = [at(1, { elevationGainM: 200 }), at(2, { elevationGainM: 1800 }), at(3, { elevationGainM: 50 })];
    expect(ids(sortRides(rides, { column: "elevation", dir: "desc" }))).toEqual([2, 1, 3]);
    expect(ids(sortRides(rides, { column: "elevation", dir: "asc" }))).toEqual([3, 1, 2]);
  });

  test("names sort A→Z ignoring case, with numbers in numeric order", () => {
    const rides = [at(1, { name: "coffee spin" }), at(2, { name: "Big Loop" }), at(3, { name: "alpine climb" })];
    expect(sortRides(rides, { column: "name", dir: "asc" }).map((r) => r.name)).toEqual(["alpine climb", "Big Loop", "coffee spin"]);
    const numbered = [at(1, { name: "Ride 10" }), at(2, { name: "Ride 2" })];
    expect(sortRides(numbered, { column: "name", dir: "asc" }).map((r) => r.name)).toEqual(["Ride 2", "Ride 10"]);
  });

  test("missing heart rate sorts last in both directions", () => {
    const rides = [at(1, { avgHr: null }), at(2, { avgHr: 150 }), at(3, { avgHr: 130 }), at(4, { avgHr: null })];
    expect(ids(sortRides(rides, { column: "hr", dir: "desc" }))).toEqual([2, 3, 1, 4]);
    expect(ids(sortRides(rides, { column: "hr", dir: "asc" }))).toEqual([3, 2, 1, 4]);
  });

  test("power: indoor rides by watts, then every outdoor ride", () => {
    const rides = [
      at(1, { avgWatts: 300 }), // outdoor: Strava's estimate, shown blank
      at(2, { sportType: "VirtualRide", avgWatts: 180 }),
      at(3, { trainer: true, avgWatts: 240 }),
      at(4, { sportType: "VirtualRide", avgWatts: null }),
    ];
    expect(ids(sortRides(rides, { column: "power", dir: "desc" }))).toEqual([3, 2, 1, 4]);
    expect(ids(sortRides(rides, { column: "power", dir: "asc" }))).toEqual([2, 3, 1, 4]);
  });

  test("a PR count of 0 is a value, a missing one sorts last", () => {
    const rides = [at(1, { prCount: null }), at(2, { prCount: 3 }), at(3, { prCount: 0 }), at(4, { prCount: 0 })];
    expect(ids(sortRides(rides, { column: "pr", dir: "asc" }))).toEqual([3, 4, 2, 1]);
    expect(ids(sortRides(rides, { column: "pr", dir: "desc" }))).toEqual([2, 3, 4, 1]);
  });

  test("ties stay newest first in both directions", () => {
    const rides = [at(5, { sufferScore: 42 }), at(1, { sufferScore: 42 }), at(3, { sufferScore: 42 }), at(2, { sufferScore: 90 })];
    expect(ids(sortRides(rides, { column: "effort", dir: "desc" }))).toEqual([2, 1, 3, 5]);
    expect(ids(sortRides(rides, { column: "effort", dir: "asc" }))).toEqual([1, 3, 5, 2]);
  });

  test("nextSort reverses the sort column and starts a new one in its first direction", () => {
    expect(nextSort(DEFAULT_SORT, "date")).toEqual({ column: "date", dir: "asc" });
    expect(nextSort({ column: "hr", dir: "asc" }, "hr")).toEqual({ column: "hr", dir: "desc" });
    expect(nextSort(DEFAULT_SORT, "elevation")).toEqual({ column: "elevation", dir: "desc" });
    expect(nextSort(DEFAULT_SORT, "name")).toEqual({ column: "name", dir: "asc" });
    expect(firstDirection("name")).toBe("asc");
    expect(firstDirection("pr")).toBe("desc");
  });

  test("type ascending follows the filter's order, each group newest first", () => {
    const rides = [
      at(1, { sportType: "MountainBikeRide" }),
      at(2, { sportType: "Ride" }),
      at(3, { sportType: "VirtualRide" }),
      at(4, { sportType: "GravelRide" }),
      at(5, { sportType: "Ride" }),
      at(6, { sportType: "Ride", trainer: true }),
    ];
    expect(ids(sortRides(rides, { column: "type", dir: "asc" }))).toEqual([3, 6, 2, 5, 4, 1]);
    expect(ids(sortRides(rides, { column: "type", dir: "desc" }))).toEqual([1, 4, 2, 5, 3, 6]);
  });

  test("nextSort onto type starts ascending, and again reverses it", () => {
    const first = nextSort(DEFAULT_SORT, "type");
    expect(first).toEqual({ column: "type", dir: "asc" });
    expect(nextSort(first, "type")).toEqual({ column: "type", dir: "desc" });
  });

  test("an unknown sport type sorts last by type in both directions", () => {
    const rides = [at(1, { sportType: "HandCycle" }), at(2, { sportType: "Ride" }), at(3, { sportType: "VirtualRide" })];
    expect(ids(sortRides(rides, { column: "type", dir: "asc" }))).toEqual([3, 2, 1]);
    expect(ids(sortRides(rides, { column: "type", dir: "desc" }))).toEqual([2, 3, 1]);
  });

  test("type is sortable between date and name, and a dropped type falls back to date", () => {
    expect(sortableColumns(layoutColumns(160)).slice(0, 3)).toEqual(["date", "type", "name"]);
    const narrow = layoutColumns(60);
    expect(sortableColumns(narrow)).not.toContain("type");
    expect(effectiveCursor("type", narrow)).toBe("date");
  });

  test("the input is not mutated", () => {
    const rides = [at(1, { distanceM: 10 }), at(2, { distanceM: 20 })];
    const copy = [...rides];
    const sorted = sortRides(rides, { column: "distance", dir: "desc" });
    expect(rides).toEqual(copy);
    expect(sorted).not.toBe(rides);
  });
});
