import { describe, expect, test } from "vitest";
import type { SegmentEffortRow } from "../src/db/repo.js";
import { dayNumber } from "../src/format.js";
import { barHeight, buildSegmentHistory, chartWindow, effortX } from "../src/screens/RideDetail/historyData.js";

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
    expect(h.chart!.bars.map((b) => b.id)).toEqual(["jun", "sep", "nov"]);
    expect(h.chart!.bars.map((b) => b.elapsedS)).toEqual([290, 272, 310]);
    expect(h.chart).toMatchObject({ fastestId: "sep", fastestS: 272, slowS: 310, capped: false });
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

  test("two efforts in one ride get a row and a bar each, in the order ridden", () => {
    const h = buildSegmentHistory(
      [
        row({ id: "b2", activityId: 9, startDateLocal: "2026-09-01T09:10:00Z", effortIndex: 3 }),
        row({ id: "b1", activityId: 9, startDateLocal: "2026-09-01T08:00:00Z", effortIndex: 1 }),
      ],
      "b1",
    );
    expect(h.rows.map((r) => r.id)).toEqual(["b2", "b1"]);
    expect(h.chart!.bars.map((b) => b.id)).toEqual(["b1", "b2"]);
  });

  test("an effort without a time is listed but left out of the chart and the fastest", () => {
    const h = buildSegmentHistory([...three(), row({ id: "none", startDateLocal: "2026-05-01T07:00:00Z", elapsedTimeS: null })], "nov");
    expect(h.rows.map((r) => r.id)).toContain("none");
    expect(h.chart!.bars.map((b) => b.id)).not.toContain("none");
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

/** Timed efforts on consecutive days, oldest first, as the store's rows (newest first). */
function timedRows(times: number[]): SegmentEffortRow[] {
  return times
    .map((t, i) => row({ id: `e${i}`, startDateLocal: new Date(Date.UTC(2026, 0, 1 + i, 7)).toISOString(), elapsedTimeS: t }))
    .reverse();
}

describe("barHeight", () => {
  const ROWS = 7;
  const FULL = 8 * ROWS;

  test("5:10 / 4:32 / 4:50: the fastest is full height, the slowest 1, the middle in between", () => {
    const c = buildSegmentHistory(three(), "nov").chart!;
    expect(barHeight(272, c, ROWS)).toBe(FULL);
    expect(barHeight(310, c, ROWS)).toBe(1);
    const mid = barHeight(290, c, ROWS);
    expect(mid).toBeGreaterThan(1);
    expect(mid).toBeLessThan(FULL);
  });

  test("4:32 / 4:40 / 4:50 / 20:00: capped at 6:48, the outlier gets 1, the rest are distinct and in order", () => {
    const c = buildSegmentHistory(timedRows([272, 280, 290, 1200]), "e0").chart!;
    expect(c.slowS).toBe(408);
    expect(c.capped).toBe(true);
    expect(barHeight(1200, c, ROWS)).toBe(1);
    const hs = [272, 280, 290].map((t) => barHeight(t, c, ROWS));
    expect(hs[0]).toBe(FULL);
    expect(hs[0]!).toBeGreaterThan(hs[1]!);
    expect(hs[1]!).toBeGreaterThan(hs[2]!);
    expect(hs[2]!).toBeGreaterThan(1);
  });

  test("equal times all get the full height", () => {
    const c = buildSegmentHistory(timedRows([272, 272, 272]), "e0").chart!;
    expect(c.bars.map((b) => barHeight(b.elapsedS, c, 2))).toEqual([16, 16, 16]);
    expect(c.fastestId).toBe("e0");
  });
});

describe("chartWindow", () => {
  const chart200 = () => buildSegmentHistory(timedRows(Array.from({ length: 200 }, (_, i) => 300 + (i % 7))), "e199").chart!;

  test("opens on the newest bars", () => {
    const w = chartWindow(chart200(), "e199", 0, 45);
    expect(w.bars).toHaveLength(45);
    expect(w.bars[0]!.id).toBe("e155");
    expect(w.bars[44]!.id).toBe("e199");
    expect(w.selected).toBe(44);
    expect(w.offset).toBe(0);
  });

  test("selecting the oldest shows the oldest bars, with the selection leftmost", () => {
    const w = chartWindow(chart200(), "e0", 0, 45);
    expect(w.bars[0]!.id).toBe("e0");
    expect(w.bars[44]!.id).toBe("e44");
    expect(w.selected).toBe(0);
    expect(w.offset).toBe(155);
  });

  test("moving the selection inside the window keeps the offset", () => {
    const c = chart200();
    const w1 = chartWindow(c, "e180", 0, 45);
    expect(w1.offset).toBe(0);
    const w2 = chartWindow(c, "e179", w1.offset, 45);
    expect(w2.offset).toBe(0);
    expect(w2.selected).toBe(w1.selected! - 1);
  });

  test("an effort with no bar keeps the offset and selects nothing", () => {
    const w = chartWindow(chart200(), "none", 30, 45);
    expect(w.offset).toBe(30);
    expect(w.selected).toBeNull();
    expect(w.bars[44]!.id).toBe("e169");
  });

  test("adding an older bar doesn't change the bars in view", () => {
    const before = chartWindow(chart200(), "e100", 0, 45);
    const rows = [...timedRows(Array.from({ length: 200 }, (_, i) => 300 + (i % 7))), row({ id: "older", startDateLocal: "2025-06-01T07:00:00Z", elapsedTimeS: 320 })];
    const after = chartWindow(buildSegmentHistory(rows, "e199").chart!, "e100", before.offset, 45);
    expect(after.offset).toBe(before.offset);
    expect(after.bars.map((b) => b.id)).toEqual(before.bars.map((b) => b.id));
  });
});
