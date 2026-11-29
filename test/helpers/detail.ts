import type { DetailedActivity, DetailedSegmentEffort, Lap, StreamSet } from "../../src/api/types.js";
import { activity } from "./fixtures.js";

export function effort(over: Partial<DetailedSegmentEffort> = {}): DetailedSegmentEffort {
  const id = over.id ?? 1000;
  return {
    id,
    name: `Segment ${id}`,
    elapsed_time: 300,
    moving_time: 295,
    start_date_local: "2026-11-20T07:10:00Z",
    distance: 1500,
    start_index: 10,
    end_index: 20,
    average_heartrate: 150,
    pr_rank: null,
    kom_rank: null,
    segment: { id: Number(id) + 1, name: `Segment ${id}`, distance: 1500, average_grade: 4.2 },
    ...over,
  };
}

export function lap(over: Partial<Lap> = {}): Lap {
  return {
    lap_index: 1,
    distance: 40123.4,
    elapsed_time: 6000,
    moving_time: 5400,
    average_speed: 7.43,
    total_elevation_gain: 512,
    average_heartrate: 142.5,
    ...over,
  };
}

export function detail(over: Partial<DetailedActivity> = {}): DetailedActivity {
  return {
    ...activity(),
    description: "Coffee loop",
    calories: 1100,
    device_name: "Garmin Edge 840",
    segment_efforts: [effort({ id: 1000, pr_rank: 1 }), effort({ id: 1002 })],
    laps: [lap()],
    ...over,
  };
}

/** `n` seconds of 1 Hz streams. */
export function streams(n: number, over: Partial<StreamSet> = {}): StreamSet {
  const time = Array.from({ length: n }, (_, i) => i);
  return {
    time,
    distance: time.map((t) => t * 7),
    altitude: time.map((t) => 100 + Math.sin(t / 60) * 10),
    heartrate: time.map(() => 140),
    ...over,
  };
}
