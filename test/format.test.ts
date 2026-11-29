import { describe, expect, test } from "vitest";
import { clock, elevationInUnit, speedInUnit } from "../src/format.js";

describe("unit conversions", () => {
  test("elevation in m or ft", () => {
    expect(elevationInUnit(100, "metric")).toBe(100);
    expect(elevationInUnit(100, "imperial")).toBeCloseTo(328.084, 3);
  });

  test("speed in km/h or mph", () => {
    expect(speedInUnit(10, "metric")).toBeCloseTo(36, 6);
    expect(speedInUnit(10, "imperial")).toBeCloseTo(22.36936, 4);
  });

  test("clock always shows hours", () => {
    expect(clock(42 * 60 + 10)).toBe("0:42:10");
    expect(clock(3 * 3600 + 5)).toBe("3:00:05");
  });
});
