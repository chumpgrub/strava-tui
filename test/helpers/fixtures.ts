import type { Athlete, SummaryActivity } from "../../src/api/types.js";

export function athlete(over: Partial<Athlete> = {}): Athlete {
  return { id: 42, firstname: "Ada", lastname: "Lovelace", measurement_preference: "meters", ftp: 250, ...over };
}

export function activity(over: Partial<SummaryActivity> = {}): SummaryActivity {
  return {
    id: 123,
    name: "Morning Ride",
    sport_type: "Ride",
    type: "Ride",
    start_date: "2026-11-20T15:00:00Z",
    start_date_local: "2026-11-20T07:00:00Z",
    distance: 40123.4,
    moving_time: 5400,
    elapsed_time: 6000,
    total_elevation_gain: 512,
    average_speed: 7.43,
    max_speed: 15.2,
    average_heartrate: 142.5,
    max_heartrate: 178,
    trainer: false,
    gear_id: "b123",
    map: { id: "a123", summary_polyline: "abc~def" },
    kudos_count: 7,
    ...over,
  };
}
