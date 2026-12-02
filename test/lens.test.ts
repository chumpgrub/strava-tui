import { describe, expect, test } from "vitest";
import type { FeedRide } from "../src/db/repo.js";
import { DEFAULT_FILTERS, type Filters } from "../src/feed/filter.js";
import {
  abbreviate,
  lensDays,
  lensMetric,
  lensName,
  lensWeeks,
  metricRounded,
  metricValue,
  monthSpan,
  tiles,
  weekCount,
  weekRange,
} from "../src/feed/lens.js";
import { mondayOf } from "../src/feed/weekly.js";
import { dayNumber } from "../src/format.js";

const NOW = new Date(2026, 10, 28, 12, 0, 0); // Sat 28 Nov 2026
const day = (s: string) => dayNumber({ year: Number(s.slice(0, 4)), month: Number(s.slice(5, 7)), day: Number(s.slice(8, 10)) });

function ride(date: string, over: Partial<FeedRide> = {}): FeedRide {
  return {
    id: 1,
    sportType: "Ride",
    name: "Morning Loop",
    startDateUtc: `${date}T08:00:00Z`,
    startDateLocal: `${date}T08:00:00Z`,
    distanceM: 40_000,
    movingTimeS: 5400,
    elevationGainM: 500,
    avgSpeedMps: 7.4,
    avgHr: 142,
    avgWatts: null,
    trainer: false,
    gearId: null,
    prCount: 0,
    sufferScore: 55,
    kilojoules: null,
    ...over,
  };
}

const f = (over: Partial<Filters>): Filters => ({ ...DEFAULT_FILTERS, ...over });

describe("lens metric", () => {
  test("follows the type filter", () => {
    expect(lensMetric(f({ type: "indoor" }))).toBe("time");
    expect(lensMetric(f({ type: "mtb" }))).toBe("elevation");
    expect(lensMetric(f({ type: "emtb" }))).toBe("elevation");
    for (const t of ["all", "outdoor", "road", "gravel", "ebike", "velomobile"] as const) expect(lensMetric(f({ type: t }))).toBe("distance");
  });

  test("values in metres and seconds; a missing elevation counts as 0", () => {
    const r = ride("2026-11-27", { elevationGainM: null });
    expect(metricValue(r, "distance")).toBe(40_000);
    expect(metricValue(r, "time")).toBe(5400);
    expect(metricValue(r, "elevation")).toBe(0);
  });

  test("rounded labels per metric", () => {
    expect(metricRounded(119_000, "distance", "imperial")).toBe("74 mi");
    expect(metricRounded(12 * 3600, "time", "metric")).toBe("12 h");
    expect(metricRounded(2500, "elevation", "imperial")).toBe("8,202 ft");
  });
});

describe("week range", () => {
  const current = mondayOf(day("2026-11-28"));
  const rides = [ride("2026-11-27"), ride("2024-05-15")];

  test("30d, 90d and year end at the current week", () => {
    const r30 = weekRange(f({ date: "30d" }), rides, NOW);
    expect(r30).toEqual({ first: mondayOf(day("2026-10-30")), last: current, fromDay: day("2026-10-30"), toDay: day("2026-11-28") });
    expect(weekCount(r30)).toBe(5);
    expect(weekRange(f({ date: "90d" }), rides, NOW).first).toBe(mondayOf(day("2026-08-31")));
    const year = weekRange(f({ date: "year" }), rides, NOW);
    expect(year.first).toBe(mondayOf(day("2026-01-01")));
    expect(year.last).toBe(current);
    expect(weekCount(year)).toBe(48);
  });

  test("all runs from the first matching ride's week", () => {
    expect(weekRange(f({ date: "all" }), rides, NOW).first).toBe(mondayOf(day("2024-05-15")));
    expect(weekRange(f({ date: "all" }), [], NOW)).toMatchObject({ first: current, last: current });
  });

  test("custom ranges, closed and open-ended", () => {
    const closed = weekRange(f({ date: "custom", from: "2024-03-01", to: "2024-10-31" }), rides, NOW);
    expect(closed).toMatchObject({ first: mondayOf(day("2024-03-01")), last: mondayOf(day("2024-10-31")) });
    expect(weekRange(f({ date: "custom", to: "2025-01-10" }), rides, NOW)).toMatchObject({ first: mondayOf(day("2024-05-15")), last: mondayOf(day("2025-01-10")) });
    expect(weekRange(f({ date: "custom", from: "2026-06-01" }), rides, NOW)).toMatchObject({ first: mondayOf(day("2026-06-01")), last: current });
  });
});

describe("weekly and daily totals", () => {
  const rides = [ride("2026-11-27"), ride("2026-11-26", { distanceM: 10_000 }), ride("2026-11-16"), ride("2025-01-01")];
  const range = { first: mondayOf(day("2026-11-09")), last: mondayOf(day("2026-11-28")) };

  test("one total per week, rides outside the range left out", () => {
    expect(lensWeeks(rides, "distance", range)).toEqual([0, 40_000, 50_000]);
    expect(lensWeeks(rides, "time", range)).toEqual([0, 5400, 10_800]);
  });

  test("daily totals within the bounds", () => {
    const days = lensDays(rides, "distance", day("2026-11-20"), day("2026-11-28"));
    expect([...days.entries()].sort()).toEqual([
      [day("2026-11-26"), 10_000],
      [day("2026-11-27"), 40_000],
    ]);
  });
});

describe("tiles", () => {
  test("all rides: count, distance, time and climbing, abbreviated from 10,000", () => {
    // 178 rides totalling 2,088 mi, 165 h and 141,076 ft
    const rides = Array.from({ length: 178 }, () =>
      ride("2026-11-27", { distanceM: (2088 * 1609.344) / 178, movingTimeS: (165 * 3600) / 178, elevationGainM: 141_076 / 3.28084 / 178 }),
    );
    expect(tiles(rides, f({}), "imperial").map((t) => `${t.value} ${t.label}`)).toEqual([
      "178 rides",
      "2,088 mi distance",
      "165 h time",
      "141k ft climbing",
    ]);
  });

  test("indoor: average power and energy replace distance and climbing", () => {
    const rides = [
      ride("2026-11-27", { sportType: "VirtualRide", avgWatts: 190, kilojoules: 26_000 }),
      ride("2026-11-26", { sportType: "VirtualRide", avgWatts: 206, kilojoules: 26_300 }),
      ride("2026-11-25", { sportType: "VirtualRide", avgWatts: null, kilojoules: null }),
    ];
    const t = tiles(rides, f({ type: "indoor" }), "imperial");
    expect(t.map((x) => `${x.value} ${x.label}`)).toEqual(["3 rides", "5 h time", "198 W avg power", "52k kJ"]);
    expect(t.filter((x) => x.strava).map((x) => x.label)).toEqual(["avg power", "kJ"]);
  });

  test("an empty lens shows zeros", () => {
    expect(tiles([], f({}), "metric").map((t) => t.value)).toEqual(["0", "0 km", "0 h", "0 m"]);
    expect(tiles([], f({ type: "indoor" }), "metric").map((t) => t.value)).toEqual(["0", "0 h", "0 W", "0"]);
  });

  test("abbreviation", () => {
    expect(abbreviate(9_999)).toBe("9,999");
    expect(abbreviate(10_000)).toBe("10k");
    expect(abbreviate(141_076)).toBe("141k");
  });
});

describe("lens name", () => {
  test("the filter description, or all rides, then the search", () => {
    const name = (id: string) => (id === "b1" ? "Tarmac" : id);
    expect(lensName(DEFAULT_FILTERS, "", "metric", name)).toBe("all rides");
    expect(lensName(f({ type: "indoor", date: "year" }), "", "metric", name)).toBe("indoor · this year");
    expect(lensName(DEFAULT_FILTERS, "commute", "metric", name)).toBe('all rides · "commute"');
    expect(lensName(f({ bike: { kind: "gear", id: "b1" } }), "commute", "metric", name)).toBe('bike: Tarmac · "commute"');
  });
});

describe("month span", () => {
  test("within a year, one month, and across a year end", () => {
    expect(monthSpan(day("2026-07-27"), day("2026-11-28"))).toBe("Jul–Nov");
    expect(monthSpan(day("2026-11-02"), day("2026-11-28"))).toBe("Nov");
    expect(monthSpan(day("2025-11-03"), day("2026-02-01"))).toBe("Nov '25–Feb '26");
  });
});
