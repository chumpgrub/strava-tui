import { describe, expect, test } from "vitest";
import type { StreamSet } from "../src/api/types.js";
import { type GpxRide, buildGpx, gpxFileName, slug } from "../src/export/gpx.js";
import { assertWellFormedXml } from "./helpers/xml.js";

const RIDE: GpxRide = {
  id: 1,
  name: "Hilly Loop",
  sportType: "Ride",
  startDateUtc: "2026-11-20T15:00:00Z",
  startDateLocal: "2026-11-20T07:00:00Z",
  trainer: false,
};

const getter = (set: StreamSet) => (type: keyof StreamSet) => set[type];

function build(set: StreamSet, ride: Partial<GpxRide> = {}) {
  const r = buildGpx({ ride: { ...RIDE, ...ride }, stream: getter(set) as never });
  if ("error" in r) throw new Error(r.error);
  assertWellFormedXml(r.xml);
  return r;
}

const trkpts = (xml: string) => xml.match(/<trkpt [^]*?<\/trkpt>/g) ?? [];

const BASE: StreamSet = {
  latlng: [
    [51.49, -0.11],
    [51.5, -0.12],
  ],
  time: [0, 90],
  altitude: [30, 32.4],
};

describe("buildGpx", () => {
  test("metadata, creator and track", () => {
    const { xml, points } = build(BASE);
    expect(points).toBe(2);
    expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(true);
    expect(xml).toContain('<gpx version="1.1" creator="strava-tui" xmlns="http://www.topografix.com/GPX/1/1"');
    expect(xml).toMatch(/<metadata>\s*<time>2026-11-20T15:00:00Z<\/time>\s*<\/metadata>/);
    expect(xml.match(/<trk>/g)).toHaveLength(1);
    expect(xml.match(/<trkseg>/g)).toHaveLength(1);
    expect(xml).toContain("<name>Hilly Loop</name>");
    expect(xml).toContain("<type>Ride</type>");
  });

  test("markup characters in the name are escaped", () => {
    const { xml } = build(BASE, { name: "Tom & Jerry <3" });
    expect(xml).toContain("<name>Tom &amp; Jerry &lt;3</name>");
  });

  test("point at 90 s has lat, lon, ele and UTC time", () => {
    const pt = trkpts(build(BASE).xml)[1]!;
    expect(pt).toContain('lat="51.5" lon="-0.12"');
    expect(pt).toContain("<ele>32.4</ele>");
    expect(pt).toContain("<time>2026-11-20T15:01:30Z</time>");
  });

  test("an invalid sample is left out", () => {
    const set: StreamSet = {
      latlng: [
        [51.49, -0.11],
        [0, 200],
        [51.5, -0.12],
      ],
      time: [0, 45, 90],
    };
    const pts = trkpts(build(set).xml);
    expect(pts).toHaveLength(2);
    expect(pts.join("")).not.toContain('lon="200"');
    expect(pts[1]).toContain("15:01:30Z");
  });

  test("no altitude stream: positions and times but no elevation", () => {
    const { xml } = build({ latlng: BASE.latlng, time: BASE.time });
    expect(xml).not.toContain("<ele>");
    expect(trkpts(xml).every((p) => p.includes("<time>"))).toBe(true);
  });

  test("hr and cad in the TrackPointExtension; no extensions without values", () => {
    const { xml } = build({ ...BASE, heartrate: [152, Number.NaN], cadence: [87.6, Number.NaN] });
    const [a, b] = trkpts(xml);
    expect(xml).toContain('xmlns:gpxtpx="http://www.garmin.com/xmlschemas/TrackPointExtension/v1"');
    expect(a).toContain("<extensions><gpxtpx:TrackPointExtension><gpxtpx:hr>152</gpxtpx:hr><gpxtpx:cad>88</gpxtpx:cad></gpxtpx:TrackPointExtension></extensions>");
    expect(b).not.toContain("<extensions>");
  });

  test("indoor power is written", () => {
    const { xml } = build({ ...BASE, watts: [245, null] }, { sportType: "VirtualRide" });
    const [a, b] = trkpts(xml);
    expect(a).toContain("<power>245</power>");
    expect(b).not.toContain("<extensions>");
    expect(build({ ...BASE, watts: [245, 250] }, { trainer: true }).xml).toContain("<power>245</power>");
  });

  test("outdoor power is left out", () => {
    expect(build({ ...BASE, watts: [245, 250] }).xml).not.toContain("<power>");
  });

  test("fewer than two valid samples is no_track", () => {
    const g = (set: StreamSet) => buildGpx({ ride: RIDE, stream: getter(set) as never });
    expect(g({ time: [0, 1] })).toEqual({ error: "no_track" });
    expect(g({ latlng: [[51.5, -0.12], [0, 200]], time: [0, 1] })).toEqual({ error: "no_track" });
  });
});

describe("gpxFileName", () => {
  test("local date, slug and id", () => {
    expect(gpxFileName(RIDE)).toBe("2026-11-20-hilly-loop-1.gpx");
  });

  test("accents and punctuation", () => {
    expect(slug("Café Drag — 2×20'")).toBe("cafe-drag-2-20");
    expect(gpxFileName({ ...RIDE, id: 42, name: "Café Drag — 2×20'" })).toBe("2026-11-20-cafe-drag-2-20-42.gpx");
  });

  test("an all-symbol name becomes ride", () => {
    expect(gpxFileName({ ...RIDE, name: "🚴‍♀️ !!! ☕" })).toBe("2026-11-20-ride-1.gpx");
  });

  test("at most 60 characters, no trailing dash", () => {
    const s = slug(`${"a".repeat(59)} b`);
    expect(s.length).toBeLessThanOrEqual(60);
    expect(s.endsWith("-")).toBe(false);
  });
});
