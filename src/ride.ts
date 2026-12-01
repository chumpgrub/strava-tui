/** Indoor rides: virtual rides and anything recorded on a trainer. Power is only shown for these. */
export function isIndoor(r: { sportType: string; trainer: boolean }): boolean {
  return r.sportType === "VirtualRide" || r.trainer;
}

export type OutdoorType = "road" | "gravel" | "mtb" | "ebike" | "emtb" | "velomobile";

/** Outdoor ride types, in display order. Ids are stable; labels are what the user sees. */
export const OUTDOOR_TYPES: readonly { id: OutdoorType; label: string; sportType: string }[] = [
  { id: "road", label: "road", sportType: "Ride" },
  { id: "gravel", label: "gravel", sportType: "GravelRide" },
  { id: "mtb", label: "mtb", sportType: "MountainBikeRide" },
  { id: "ebike", label: "e-bike", sportType: "EBikeRide" },
  { id: "emtb", label: "e-mtb", sportType: "EMountainBikeRide" },
  { id: "velomobile", label: "velomobile", sportType: "Velomobile" },
];

export type RideCategory = "indoor" | OutdoorType;

/** Every ride type, in the filter's order. A type's index here is its sort key. */
export const RIDE_CATEGORIES: readonly RideCategory[] = ["indoor", ...OUTDOOR_TYPES.map((t) => t.id)];

/** What the user sees for a ride type, e.g. "e-bike". */
export function categoryLabel(c: RideCategory): string {
  return c === "indoor" ? "indoor" : OUTDOOR_TYPES.find((t) => t.id === c)!.label;
}

/** A ride's type: indoor (whatever its sport type), else its outdoor type, or undefined for an unknown sport type. */
export function rideCategory(r: { sportType: string; trainer: boolean }): RideCategory | undefined {
  if (isIndoor(r)) return "indoor";
  return OUTDOOR_TYPES.find((t) => t.sportType === r.sportType)?.id;
}
