import { describe, expect, test } from "vitest";
import { categoryLabel, OUTDOOR_TYPES, RIDE_CATEGORIES, rideCategory } from "../src/ride.js";

describe("rideCategory", () => {
  test("VirtualRide is indoor", () => {
    expect(rideCategory({ sportType: "VirtualRide", trainer: false })).toBe("indoor");
  });

  test("a trainer Ride is indoor, not road", () => {
    expect(rideCategory({ sportType: "Ride", trainer: true })).toBe("indoor");
    expect(rideCategory({ sportType: "MountainBikeRide", trainer: true })).toBe("indoor");
  });

  test("each outdoor sport type maps to its id", () => {
    expect(OUTDOOR_TYPES.map((t) => [t.sportType, rideCategory({ sportType: t.sportType, trainer: false })])).toEqual([
      ["Ride", "road"],
      ["GravelRide", "gravel"],
      ["MountainBikeRide", "mtb"],
      ["EBikeRide", "ebike"],
      ["EMountainBikeRide", "emtb"],
      ["Velomobile", "velomobile"],
    ]);
  });

  test("an unknown sport type gives undefined", () => {
    expect(rideCategory({ sportType: "HandCycle", trainer: false })).toBeUndefined();
  });
});

describe("ride categories", () => {
  test("RIDE_CATEGORIES is indoor then the outdoor types, in filter order", () => {
    expect(RIDE_CATEGORIES).toEqual(["indoor", "road", "gravel", "mtb", "ebike", "emtb", "velomobile"]);
  });

  test("categoryLabel gives what the user sees", () => {
    expect(RIDE_CATEGORIES.map(categoryLabel)).toEqual(["indoor", "road", "gravel", "mtb", "e-bike", "e-mtb", "velomobile"]);
  });
});
