/** Indoor rides: virtual rides and anything recorded on a trainer. Power is only shown for these. */
export function isIndoor(r: { sportType: string; trainer: boolean }): boolean {
  return r.sportType === "VirtualRide" || r.trainer;
}
