/** Series colours for charts (fixed until themes arrive). */
export const SERIES_COLORS = {
  elevation: "#8a8f98",
  speed: "#4aa3df",
  heartrate: "#e5484d",
  power: "#f5a524",
  cadence: "#30a46c",
} as const;

/** Strava orange, used for accents such as the readout label. */
export const ACCENT = "#fc4c02";

/** The rest of the route around a highlighted segment: present for context, quiet beside the accent. */
export const ROUTE_DIM = "#4b5058";

/** The route colour gradient, low to high (blue → green → yellow → orange → red), shared by every metric. */
export const ROUTE_GRADIENT = ["#3b82f6", "#22c55e", "#a3e635", "#facc15", "#f97316", "#ef4444"] as const;

/** Start and finish marker colours (a hint only: the glyphs carry the meaning). */
export const MARKER_COLORS = { start: "#30a46c", finish: "#e5484d" } as const;

/** Fitness screen colours: fitness and fatigue must differ; labels name each, so colour isn't the only cue. */
export const FITNESS_COLORS = {
  ctl: "#4aa3df",
  atl: "#e5484d",
  form: "#f5a524",
  load: "#8a8f98",
} as const;

/** Zone colours, Z1 to Z5 (grey → blue → green → orange → red); zones past the fifth take the last colour. Labels carry the numbers, so colour isn't the only cue. */
export const ZONE_COLORS = ["#8a8f98", "#4aa3df", "#30a46c", "#f5a524", "#e5484d"] as const;

export const zoneColor = (i: number): string => ZONE_COLORS[Math.min(i, ZONE_COLORS.length - 1)]!;
