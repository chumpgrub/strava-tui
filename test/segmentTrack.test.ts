import { describe, expect, test } from "vitest";
import type { StreamValues } from "../src/api/types.js";
import { pointAt } from "../src/render/map.js";
import { segmentProfile, segmentTrack } from "../src/screens/RideDetail/segmentTrack.js";

type Three = Pick<StreamValues, "latlng" | "altitude" | "distance">;

const N = 100;
const ride: Three = {
  latlng: Array.from({ length: N }, (_, i) => [45 + i * 0.0001, 5] as [number, number]),
  altitude: Array.from({ length: N }, (_, i) => 300 + i),
  distance: Array.from({ length: N }, (_, i) => i * 10),
};
const effort = { startIndex: 40, endIndex: 60 };

describe("segmentTrack", () => {
  const latlngOf = (s: Partial<Three>) => {
    const asked: string[] = [];
    return { asked, read: (type: "latlng") => (asked.push(type), s.latlng) };
  };

  test("uncached streams: nothing is read", () => {
    const r = latlngOf(ride);
    expect(segmentTrack(effort, false, r.read)).toEqual({ kind: "uncached" });
    expect(r.asked).toEqual([]);
  });

  test("missing, reversed or out-of-range indices are unplaced", () => {
    const read = latlngOf(ride).read;
    expect(segmentTrack({ startIndex: null, endIndex: 60 }, true, read).kind).toBe("unplaced");
    expect(segmentTrack({ startIndex: 40, endIndex: null }, true, read).kind).toBe("unplaced");
    expect(segmentTrack({ startIndex: 60, endIndex: 40 }, true, read).kind).toBe("unplaced");
    expect(segmentTrack({ startIndex: 40, endIndex: N }, true, read).kind).toBe("unplaced");
  });

  test("a route matched to samples, reading only latlng", () => {
    const r = latlngOf(ride);
    const t = segmentTrack(effort, true, r.read);
    if (t.kind !== "ok") throw new Error(t.kind);
    expect([t.from, t.to]).toEqual([40, 60]);
    expect(t.route?.matched).toBe(true);
    expect(t.route?.length).toBe(N);
    expect(pointAt(t.route!, 40)).not.toBeNull();
    expect(r.asked).toEqual(["latlng"]);
  });

  test("no latlng, or none valid over the segment: no route", () => {
    expect(segmentTrack(effort, true, latlngOf({}).read)).toMatchObject({ kind: "ok", route: null });
    const latlng = ride.latlng.map((p, i) => (i >= 40 && i <= 60 ? ([0, 999] as [number, number]) : p));
    expect(segmentTrack(effort, true, latlngOf({ latlng }).read)).toMatchObject({ kind: "ok", route: null });
  });
});

describe("segmentProfile", () => {
  /** An effort over samples `from..to` of ride `activityId`, `distanceM` long. */
  const e = (id: string, activityId: number, from: number, to: number, distanceM: number, date = "2026-06-01T08:00:00Z") => ({
    id,
    activityId,
    startIndex: from,
    endIndex: to,
    distanceM,
    startDateLocal: date,
  });
  function reader(rides: Record<number, Partial<Three>>) {
    const asked: [number, string][] = [];
    const read = <K extends "altitude" | "distance">(id: number, type: K) => {
      asked.push([id, type]);
      return rides[id]?.[type] as Three[K] | undefined;
    };
    return { read, asked };
  }
  // Ride 1 climbs 1 m a sample; ride 2 climbs 2 m a sample.
  const steep: Three = { ...ride, altitude: Array.from({ length: N }, (_, i) => 500 + 2 * i) };

  test("from the effort with the most samples per metre, whichever is listed first", () => {
    const sparse = e("sparse", 1, 40, 45, 200); // 6 samples over 200 m
    const dense = e("dense", 2, 40, 60, 200); // 21 samples
    const p = segmentProfile([sparse, dense], reader({ 1: ride, 2: steep }).read)!;
    expect(p.x).toHaveLength(21);
    expect(p.y.at(-1)).toBe(40);
  });

  test("the newest wins a tie", () => {
    const older = e("older", 1, 40, 60, 200, "2025-01-01T08:00:00Z");
    const newer = e("newer", 2, 40, 60, 200, "2026-01-01T08:00:00Z");
    expect(segmentProfile([older, newer], reader({ 1: ride, 2: steep }).read)!.y.at(-1)).toBe(40);
  });

  test("x from 0 and y relative to the start, going negative on a dip", () => {
    // Level at 300 m, then 5 m lower after sample 45.
    const dip: Three = { ...ride, altitude: Array.from({ length: N }, (_, i) => (i <= 45 ? 300 : 295)) };
    const p = segmentProfile([e("a", 1, 40, 60, 200)], reader({ 1: dip }).read)!;
    expect(p.x[0]).toBe(0);
    expect(p.x.at(-1)).toBe(200);
    expect(p.y[0]).toBe(0);
    expect(Math.min(...p.y)).toBe(-5);
  });

  test("an effort whose ride lacks altitude is skipped for the next", () => {
    const dense = e("dense", 1, 40, 60, 200);
    const sparse = e("sparse", 2, 40, 50, 200);
    const r = reader({ 1: { distance: ride.distance }, 2: steep });
    const p = segmentProfile([dense, sparse], r.read)!;
    expect(p.x).toHaveLength(11);
    expect(r.asked.map(([id]) => id)).toEqual([1, 1, 2, 2]);
  });

  test("streams are read only until one effort works", () => {
    const r = reader({ 1: ride, 2: steep, 3: ride });
    segmentProfile([e("a", 1, 40, 60, 200), e("b", 2, 40, 50, 200), e("c", 3, 40, 45, 200)], r.read);
    expect(r.asked).toEqual([
      [1, "altitude"],
      [1, "distance"],
    ]);
  });

  test("null when no effort has the data, or none is placed", () => {
    expect(segmentProfile([e("a", 1, 40, 60, 200)], reader({}).read)).toBeNull();
    expect(segmentProfile([{ ...e("a", 1, 40, 60, 200), startIndex: null }], reader({ 1: ride }).read)).toBeNull();
    expect(segmentProfile([e("a", 1, 40, N, 200)], reader({ 1: ride }).read)).toBeNull();
    expect(segmentProfile([], reader({}).read)).toBeNull();
  });
});
