import { describe, expect, test } from "vitest";
import type { SegmentEffortRow } from "../src/db/repo.js";
import { dayNumber } from "../src/format.js";
import { buildSegmentHistory, effortX } from "../src/screens/RideDetail/historyData.js";

let n = 0;
function row(over: Partial<SegmentEffortRow> = {}): SegmentEffortRow {
  n++;
  return {
    id: String(n),
    segmentId: 77,
    name: "Col de Test",
    effortIndex: 0,
    startIndex: null,
    endIndex: null,
    distanceM: 2100,
    avgGrade: 6.1,
    elapsedTimeS: 300,
    movingTimeS: 300,
    avgHr: 150,
    avgWatts: null,
    prRank: null,
    komRank: null,
    startDateLocal: "2026-11-20T07:30:00Z",
    activityId: n,
    rideName: `Ride ${n}`,
    sportType: "Ride",
    trainer: false,
    ...over,
  };
}

// The store's order: newest first.
const three = () => [
  row({ id: "nov", startDateLocal: "2026-11-20T07:30:00Z", elapsedTimeS: 310 }),
  row({ id: "sep", startDateLocal: "2026-09-01T08:00:00Z", elapsedTimeS: 272 }),
  row({ id: "jun", startDateLocal: "2026-06-03T07:15:00Z", elapsedTimeS: 290 }),
];

describe("buildSegmentHistory", () => {
  test("rows newest first, chart in date order", () => {
    const h = buildSegmentHistory(three(), "nov");
    expect(h.rows.map((r) => r.id)).toEqual(["nov", "sep", "jun"]);
    expect(h.chart!.ids).toEqual(["jun", "sep", "nov"]);
    expect(h.chart!.y).toEqual([290, 272, 310]);
    expect(h.chart!.range).toEqual([effortX("2026-06-03T07:15:00Z") - 1, effortX("2026-11-20T07:30:00Z") + 1]);
  });

  test("the fastest is 4:32 among 5:10, 4:32 and 4:50", () => {
    expect(buildSegmentHistory(three(), "nov").fastest?.id).toBe("sep");
  });

  test("a tie goes to the earliest", () => {
    const h = buildSegmentHistory(
      [row({ id: "new", startDateLocal: "2026-11-20T07:30:00Z", elapsedTimeS: 280 }), row({ id: "old", startDateLocal: "2026-06-03T07:15:00Z", elapsedTimeS: 280 })],
      "new",
    );
    expect(h.fastest?.id).toBe("old");
  });

  test("two efforts in one ride get a row and a point each, at different x", () => {
    const h = buildSegmentHistory(
      [
        row({ id: "b2", activityId: 9, startDateLocal: "2026-09-01T09:10:00Z", effortIndex: 3 }),
        row({ id: "b1", activityId: 9, startDateLocal: "2026-09-01T08:00:00Z", effortIndex: 1 }),
      ],
      "b1",
    );
    expect(h.rows.map((r) => r.id)).toEqual(["b2", "b1"]);
    expect(h.chart!.ids).toEqual(["b1", "b2"]);
    expect(h.chart!.x[1]! - h.chart!.x[0]!).toBeCloseTo(70 / 1440);
  });

  test("an effort without a time is listed but left out of the chart and the fastest", () => {
    const h = buildSegmentHistory([...three(), row({ id: "none", startDateLocal: "2026-05-01T07:00:00Z", elapsedTimeS: null })], "nov");
    expect(h.rows.map((r) => r.id)).toContain("none");
    expect(h.chart!.ids).not.toContain("none");
    expect(h.fastest?.id).toBe("sep");
    expect(h.timed).toBe(3);
  });

  test("under two timed efforts gives no chart", () => {
    expect(buildSegmentHistory([row({ id: "a" })], "a").chart).toBeNull();
    expect(buildSegmentHistory([row({ id: "a" }), row({ id: "b", elapsedTimeS: null })], "a").chart).toBeNull();
    expect(buildSegmentHistory([row({ id: "b", elapsedTimeS: null })], "b").fastest).toBeNull();
  });

  test("the header comes from the current effort", () => {
    const h = buildSegmentHistory(
      [row({ id: "a", name: "Old name", distanceM: 2000 }), row({ id: "b", name: "Col de Test", distanceM: 2100, avgGrade: 6.1 })],
      "b",
    );
    expect(h.header).toEqual({ name: "Col de Test", distanceM: 2100, avgGrade: 6.1 });
  });

  test("x is the day number plus the time of day", () => {
    expect(effortX("2026-09-01T12:00:00Z")).toBe(dayNumber({ year: 2026, month: 9, day: 1 }) + 0.5);
  });
});
