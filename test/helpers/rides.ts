import type { AthleteZones } from "../../src/api/types.js";
import { detail, effort, lap, streams } from "./detail.js";
import { activity } from "./fixtures.js";

export const HR_ZONES: AthleteZones = {
  heart_rate: {
    custom_zones: false,
    zones: [
      { min: 0, max: 120 },
      { min: 120, max: 145 },
      { min: 145, max: 160 },
      { min: 160, max: 175 },
      { min: 175, max: -1 },
    ],
  },
};

const hour = Array.from({ length: 3600 }, (_, i) => i);

/** An outdoor ride (id 1): HR, GPS-ish streams, segments with PRs and a KOM, two laps. */
const outdoorSummary = activity({
    id: 1,
    name: "Hilly Loop",
    start_date: "2026-11-20T15:00:00Z",
    start_date_local: "2026-11-20T07:00:00Z",
    distance: 25_200,
    moving_time: 3600,
    elapsed_time: 3900,
    average_watts: 180,
    suffer_score: 88,
});

export const OUTDOOR = {
  summary: outdoorSummary,
  detail: detail({
    ...outdoorSummary,
    description: "Windy out there.",
    calories: 900,
    device_name: "Garmin Edge 840",
    segment_efforts: [
      effort({ id: 10, name: "Col de Test", pr_rank: 1, kom_rank: 4 }),
      effort({ id: 11, name: "Sprint Lane", pr_rank: 3 }),
      effort({ id: 12, name: "Café Drag" }),
    ],
    laps: [lap({ lap_index: 1, distance: 12_000 }), lap({ lap_index: 2, distance: 13_200 })],
  }),
  // 7 m/s for an hour; 18 min in HR zone 2, the rest in zone 3
  streams: streams(3600, { heartrate: hour.map((t) => (t < 1080 ? 130 : 150)) }),
};

/** An indoor virtual ride (id 2) with power. */
const indoorSummary = activity({
    id: 2,
    name: "Zwift Climb",
    sport_type: "VirtualRide",
    type: "VirtualRide",
    trainer: true,
    gear_id: null,
    start_date: "2026-11-19T18:00:00Z",
    start_date_local: "2026-11-19T18:00:00Z",
    distance: 30_000,
    moving_time: 3600,
    elapsed_time: 3600,
    average_watts: 200,
});

export const INDOOR = {
  summary: indoorSummary,
  detail: detail({ ...indoorSummary, segment_efforts: [], laps: [lap()], description: null }),
  streams: streams(3600, { watts: hour.map(() => 200), altitude: undefined }),
};
