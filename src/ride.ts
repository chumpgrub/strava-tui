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

/** A ride's type: indoor (whatever its sport type), else its outdoor type, or undefined for an unknown sport type. */
export function rideCategory(r: { sportType: string; trainer: boolean }): "indoor" | OutdoorType | undefined {
  if (isIndoor(r)) return "indoor";
  return OUTDOOR_TYPES.find((t) => t.sportType === r.sportType)?.id;
}
