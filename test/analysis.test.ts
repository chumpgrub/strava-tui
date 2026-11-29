import { describe, expect, test } from "vitest";
import { effectiveFtp } from "../src/analysis/ftp.js";
import { intensityFactor, normalizedPower, powerMetrics, resample1s, tss } from "../src/analysis/power.js";
import { distanceSplits } from "../src/analysis/splits.js";
import { cogganZones, hrZones, normalizeStravaZones, powerZones, timeInZones } from "../src/analysis/zones.js";

const seconds = (n: number) => Array.from({ length: n }, (_, i) => i);

describe("effectiveFtp", () => {
  test("config override, then Strava, then unknown", () => {
    expect(effectiveFtp(255, 240)).toBe(255);
    expect(effectiveFtp(undefined, 240)).toBe(240);
    expect(effectiveFtp(undefined, 0)).toBeNull();
    expect(effectiveFtp(undefined, null)).toBeNull();
  });
});

describe("power", () => {
  test("steady 200 W for an hour at FTP 250: NP 200, IF 0.80, TSS 64", () => {
    const m = powerMetrics({ time: seconds(3600), watts: seconds(3600).map(() => 200), movingTimeS: 3600, ftp: 250 });
    expect(m.np).toBeCloseTo(200, 6);
    expect(m.intensityFactor!.toFixed(2)).toBe("0.80");
    expect(m.tss).toBe(64);
    expect(m.maxPower).toBe(200);
  });

  test("variable effort raises NP above the average", () => {
    const watts = seconds(3600).map((t) => (Math.floor(t / 60) % 2 === 0 ? 300 : 100));
    const np = normalizedPower(resample1s(seconds(3600), watts))!;
    expect(np).toBeGreaterThan(200);
  });

  test("under 30 s of power data: NP, IF and TSS unavailable", () => {
    const m = powerMetrics({ time: seconds(20), watts: seconds(20).map(() => 250), movingTimeS: 20, ftp: 250 });
    expect(m).toMatchObject({ np: null, intensityFactor: null, tss: null, maxPower: 250 });
  });

  test("no FTP: NP only; no stream: Strava's max power", () => {
    const m = powerMetrics({ time: seconds(600), watts: seconds(600).map(() => 180), movingTimeS: 600, ftp: null });
    expect(m.np).toBeCloseTo(180);
    expect(m.tss).toBeNull();
    expect(powerMetrics({ movingTimeS: 600, ftp: 250, fallbackMax: 650 })).toEqual({
      np: null,
      intensityFactor: null,
      tss: null,
      maxPower: 650,
    });
  });

  test("resampling holds values between samples and skips pauses", () => {
    expect(resample1s([0, 2, 3, 100, 101], [10, 20, 30, 40, 50])).toEqual([10, 10, 20, 40, 50]);
    expect(resample1s([0, 1, 2], [5, null, 7])).toEqual([5, 0, 7]);
  });

  test("IF and TSS formulas", () => {
    expect(intensityFactor(225, 250)).toBeCloseTo(0.9);
    expect(tss(7200, 225, 250)).toBe(162);
  });
});

describe("zones", () => {
  const hr = normalizeStravaZones([
    { min: 0, max: 120 },
    { min: 120, max: 145 },
    { min: 145, max: 160 },
    { min: 160, max: -1 },
  ])!;

  test("Strava zones become half-open, top zone unbounded", () => {
    expect(hr[3]).toEqual({ min: 160, max: null });
    expect(normalizeStravaZones([])).toBeNull();
    expect(hrZones(undefined)).toBeNull();
  });

  test("a boundary value counts toward the higher zone", () => {
    expect(timeInZones([0, 1, 2], [144, 145, 145], hr)).toEqual([0, 1, 2, 0]);
  });

  test("pauses longer than 30 s are not counted", () => {
    // 10 s riding, a 600 s café stop, 10 s riding
    const time = [...seconds(10), ...seconds(11).map((t) => 609 + t)];
    const values = time.map(() => 130);
    const t = timeInZones(time, values, hr);
    expect(t[1]).toBe(9 + 11);
  });

  test("18 of 60 minutes in zone 2", () => {
    const time = seconds(3600);
    const values = time.map((t) => (t < 1080 ? 130 : 150));
    const t = timeInZones(time, values, hr);
    expect(t[1]).toBe(1080);
    expect(t[2]).toBe(2520);
  });

  test("Coggan zones from FTP 300: Z4 is 270–315 W", () => {
    const z = cogganZones(300);
    expect(z).toHaveLength(7);
    expect(z[3]).toEqual({ min: 270, max: 315 });
    expect(z[6]).toEqual({ min: 450, max: null });
  });

  test("power zone source: config FTP, Strava zones, Strava FTP", () => {
    const zones = { power: { zones: [{ min: 0, max: 150 }, { min: 150, max: -1 }] } };
    expect(powerZones({ configFtp: 300, zones, stravaFtp: 240 })![3]).toEqual({ min: 270, max: 315 });
    expect(powerZones({ zones, stravaFtp: 240 })).toEqual([{ min: 0, max: 150 }, { min: 150, max: null }]);
    expect(powerZones({ zones: {}, stravaFtp: 200 })).toEqual(cogganZones(200));
    expect(powerZones({ zones: {}, stravaFtp: null })).toBeNull();
  });
});

describe("distance splits", () => {
  // Constant 5 m/s
  const ride = (metres: number) => {
    const n = Math.ceil(metres / 5) + 1;
    const time = seconds(n);
    return { time, distance: time.map((t) => Math.min(metres, t * 5)) };
  };

  test("42.3 km metric: 42 full splits and a 0.3 km partial", () => {
    const { time, distance } = ride(42_300);
    const s = distanceSplits({ distance, time, unitM: 1000 });
    expect(s).toHaveLength(43);
    expect(s[0]).toMatchObject({ index: 1, distanceM: 1000, timeS: 200, avgSpeedMps: 5 });
    expect(s[42]!.distanceM).toBeCloseTo(300);
    expect(s[0]!.elevationChangeM).toBeNull();
    expect(s[0]!.avgHr).toBeNull();
  });

  test("20.05 miles imperial: the short remainder is dropped", () => {
    const { time, distance } = ride(20.05 * 1609.344);
    expect(distanceSplits({ distance, time, unitM: 1609.344 })).toHaveLength(20);
  });

  test("boundaries are interpolated; elevation and HR per split", () => {
    const time = [0, 20, 40];
    const distance = [0, 500, 2000];
    const altitude = [100, 110, 130];
    const heartrate = [120, 140, 160];
    const s = distanceSplits({ distance, time, unitM: 1000, altitude, heartrate });
    // 1000 m is a third of the way from 500 to 2000 → t ≈ 26.67 s, altitude ≈ 116.67 m
    expect(s).toHaveLength(2);
    expect(s[0]!.timeS).toBeCloseTo(26.667, 2);
    expect(s[0]!.elevationChangeM).toBeCloseTo(16.667, 2);
    // step-hold: 20 s at 120, then 6.67 s at 140
    expect(s[0]!.avgHr).toBeCloseTo(125, 1);
  });

  test("without a moving stream, pauses are left out of split time and heart rate", () => {
    const s = distanceSplits({ distance: [0, 400, 1000], time: [0, 10, 610], unitM: 1000, heartrate: [150, 90, 90] });
    expect(s[0]!.timeS).toBe(10);
    expect(s[0]!.avgSpeedMps).toBe(100);
    expect(s[0]!.avgHr).toBe(150);
  });

  test("split time is moving time from Strava's moving stream, like Strava's splits", () => {
    // 1 Hz for 400 s; the rider stands still (recording) from 100 s to 300 s.
    const time = seconds(401);
    const moving = time.map((t) => t <= 100 || t > 300);
    const distance = time.map((t) => (t <= 100 ? t * 5 : t <= 300 ? 500 : 500 + (t - 300) * 5));
    const s = distanceSplits({ distance, time, unitM: 1000, moving });
    expect(s[0]!.timeS).toBeCloseTo(200);
    expect(s[0]!.avgSpeedMps).toBeCloseTo(5);
  });

  test("no distance stream: no splits", () => {
    expect(distanceSplits({ distance: [], time: [], unitM: 1000 })).toEqual([]);
  });
});
