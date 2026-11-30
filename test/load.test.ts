import { describe, expect, test } from "vitest";
import { effectiveFtp, effectiveLthr, resolveFtp } from "../src/analysis/ftp.js";
import { hrLoad, hrRate, rideLoad } from "../src/analysis/load.js";
import type { StreamSet, StreamType, StreamValues } from "../src/api/types.js";
import { HR_ZONES } from "./helpers/rides.js";

const seconds = (n: number, from = 0) => Array.from({ length: n }, (_, i) => from + i);
const getter = (set: StreamSet) => <K extends StreamType>(t: K) => set[t] as StreamValues[K] | undefined;

describe("FTP source", () => {
  test("config, then Strava, then unknown", () => {
    expect(resolveFtp(255, 240)).toEqual({ watts: 255, source: "config" });
    expect(resolveFtp(undefined, 240)).toEqual({ watts: 240, source: "strava" });
    expect(resolveFtp(undefined, null)).toBeNull();
    expect(effectiveFtp(undefined, 240)).toBe(240);
  });
});

describe("effectiveLthr", () => {
  test("config override wins over Strava zones", () => {
    expect(effectiveLthr(172, HR_ZONES, undefined)).toEqual({ bpm: 172, source: "config" });
  });
  test("estimated from Strava zones: zone 4's lower bound", () => {
    expect(effectiveLthr(undefined, HR_ZONES, 190)).toEqual({ bpm: 160, source: "strava-zones" });
  });
  test("estimated from max HR: 89 %, rounded", () => {
    expect(effectiveLthr(undefined, undefined, 190)).toEqual({ bpm: 169, source: "max-hr" });
    expect(effectiveLthr(undefined, { heart_rate: { zones: [] } }, 190)).toEqual({ bpm: 169, source: "max-hr" });
  });
  test("fewer than four zones are not used", () => {
    const three = { heart_rate: { zones: [{ min: 0, max: 120 }, { min: 120, max: 150 }, { min: 150, max: -1 }] } };
    expect(effectiveLthr(undefined, three, undefined)).toBeNull();
  });
  test("unknown", () => {
    expect(effectiveLthr(undefined, undefined, undefined)).toBeNull();
  });
});

describe("hrLoad", () => {
  test("an hour at threshold is 100", () => {
    expect(hrLoad(seconds(3600), seconds(3600).map(() => 170), 170)).toBe(100);
  });

  test("30 minutes at 170 and 30 at 150 with LTHR 170 is 78", () => {
    expect(hrLoad(seconds(3600), seconds(3600).map((t) => (t < 1800 ? 170 : 150)), 170)).toBe(78);
  });

  test("each rate boundary (LTHR 200)", () => {
    const cases: [number, number][] = [
      [161, 30], [162, 55], [179, 55], [180, 70], [187, 70], [188, 80],
      [199, 80], [200, 100], [205, 100], [206, 120], [211, 120], [212, 140],
    ];
    for (const [bpm, rate] of cases) expect([bpm, hrRate(bpm, 200)]).toEqual([bpm, rate]);
    // 81 % of 170 is 137.7: the boundary holds without float error
    expect(hrRate(137.7, 170)).toBe(55);
  });

  test("a 1,200-second café stop earns nothing", () => {
    const time = [...seconds(1800), ...seconds(1800, 3000)];
    expect(hrLoad(time, time.map(() => 170), 170)).toBe(100);
  });

  test("samples with no heart rate earn nothing", () => {
    const hr = seconds(3600).map((t) => (t % 2 === 0 ? 170 : null));
    expect(hrLoad(seconds(3600), hr, 170)).toBe(50);
  });
});

describe("rideLoad", () => {
  const hour = seconds(3600);
  const base = { movingTimeS: 3600, avgHr: 150 };

  test("indoor ride at 200 W with FTP 250: 64 by power", () => {
    const stream = getter({ time: hour, watts: hour.map(() => 200), heartrate: hour.map(() => 170) });
    expect(rideLoad({ ...base, indoor: true, stream, ftp: 250, lthr: 170 })).toEqual({ load: 64, method: "power", lowConfidence: false });
  });

  test("indoor ride without FTP falls back to heart rate", () => {
    const stream = getter({ time: hour, watts: hour.map(() => 200), heartrate: hour.map(() => 170) });
    expect(rideLoad({ ...base, indoor: true, stream, ftp: null, lthr: 170 })).toEqual({ load: 100, method: "hr", lowConfidence: false });
  });

  test("indoor ride with under 30 s of power uses heart rate", () => {
    const stream = getter({ time: hour, watts: hour.map((t) => (t < 20 ? 200 : null)), heartrate: hour.map(() => 170) });
    expect(rideLoad({ ...base, indoor: true, stream, ftp: 250, lthr: 170 }).method).toBe("hr");
  });

  test("outdoor ride with Strava power uses heart rate", () => {
    const stream = getter({ time: hour, watts: hour.map(() => 200), heartrate: hour.map(() => 170) });
    expect(rideLoad({ ...base, indoor: false, stream, ftp: 250, lthr: 170 })).toEqual({ load: 100, method: "hr", lowConfidence: false });
  });

  test("no streams cached: estimated from average HR, low confidence", () => {
    expect(rideLoad({ indoor: false, movingTimeS: 7200, avgHr: 150, ftp: 250, lthr: 170 })).toEqual({
      load: 110,
      method: "estimate",
      lowConfidence: true,
    });
  });

  test("streams without heart rate: estimate from the summary", () => {
    const stream = getter({ time: hour });
    expect(rideLoad({ ...base, indoor: false, stream, ftp: 250, lthr: 170 }).method).toBe("estimate");
  });

  test("no heart rate and no power: no load", () => {
    const stream = getter({ time: hour });
    expect(rideLoad({ indoor: false, movingTimeS: 3600, avgHr: null, stream, ftp: 250, lthr: 170 })).toEqual({
      load: null,
      method: "none",
      lowConfidence: false,
    });
  });

  test("LTHR unknown: heart-rate rides have no load", () => {
    const stream = getter({ time: hour, heartrate: hour.map(() => 170) });
    expect(rideLoad({ ...base, indoor: false, stream, ftp: 250, lthr: null }).method).toBe("none");
  });
});
