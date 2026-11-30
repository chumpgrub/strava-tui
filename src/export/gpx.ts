import type { StreamType, StreamValues } from "../api/types.js";
import type { CachedActivity } from "../db/repo.js";
import { parseLocalDate } from "../format.js";
import { validLatLng } from "../render/map.js";
import { isIndoor } from "../ride.js";

export type GpxRide = Pick<CachedActivity, "id" | "name" | "sportType" | "startDateUtc" | "startDateLocal" | "trainer">;
export type StreamGetter = <K extends StreamType>(type: K) => StreamValues[K] | undefined;

export type GpxResult = { xml: string; points: number } | { error: "no_track" };

const GPX_NS = "http://www.topografix.com/GPX/1/1";
const TPX_NS = "http://www.garmin.com/xmlschemas/TrackPointExtension/v1";

export function escapeXml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[c]!);
}

/** UTC, to whole seconds: `2026-11-20T15:01:30Z`. */
const isoSeconds = (ms: number) => new Date(Math.round(ms / 1000) * 1000).toISOString().replace(/\.\d{3}Z$/, "Z");

const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** A GPX 1.1 document from a ride's cached streams; `no_track` when there are fewer than two valid `latlng` samples. */
export function buildGpx(input: { ride: GpxRide; stream: StreamGetter }): GpxResult {
  const { ride, stream } = input;
  const latlng = stream("latlng") ?? [];
  const time = stream("time");
  const altitude = stream("altitude");
  const hr = stream("heartrate");
  const cad = stream("cadence");
  const watts = isIndoor(ride) ? stream("watts") : undefined;
  const startMs = Date.parse(ride.startDateUtc);
  const start = isoSeconds(startMs);

  const pts: string[] = [];
  for (let i = 0; i < latlng.length; i++) {
    const p = latlng[i];
    if (!validLatLng(p)) continue;
    let pt = `      <trkpt lat="${String(p[0])}" lon="${String(p[1])}">`;
    const ele = altitude?.[i];
    if (num(ele)) pt += `<ele>${ele.toFixed(1)}</ele>`;
    const t = time?.[i];
    if (num(t) && Number.isFinite(startMs)) pt += `<time>${isoSeconds(startMs + t * 1000)}</time>`;
    const h = hr?.[i];
    const c = cad?.[i];
    const w = watts?.[i];
    let ext = "";
    if (num(w)) ext += `<power>${Math.round(w)}</power>`;
    if (num(h) || num(c)) {
      ext += "<gpxtpx:TrackPointExtension>";
      if (num(h)) ext += `<gpxtpx:hr>${Math.round(h)}</gpxtpx:hr>`;
      if (num(c)) ext += `<gpxtpx:cad>${Math.round(c)}</gpxtpx:cad>`;
      ext += "</gpxtpx:TrackPointExtension>";
    }
    if (ext) pt += `<extensions>${ext}</extensions>`;
    pts.push(`${pt}</trkpt>`);
  }
  if (pts.length < 2) return { error: "no_track" };

  const xml = [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<gpx version="1.1" creator="strava-tui" xmlns="${GPX_NS}" xmlns:gpxtpx="${TPX_NS}">`,
    `  <metadata>`,
    `    <time>${start}</time>`,
    `  </metadata>`,
    `  <trk>`,
    `    <name>${escapeXml(ride.name)}</name>`,
    `    <type>${escapeXml(ride.sportType)}</type>`,
    `    <trkseg>`,
    ...pts,
    `    </trkseg>`,
    `  </trk>`,
    `</gpx>`,
    ``,
  ].join("\n");
  return { xml, points: pts.length };
}

const SLUG_MAX = 60;

/** The ride's name made safe for a file name: ASCII letters and digits joined by `-`, at most 60 characters. */
export function slug(name: string): string {
  const s = name
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, SLUG_MAX)
    .replace(/-+$/, "");
  return s || "ride";
}

/** `YYYY-MM-DD-<slug>-<id>.gpx`, from the ride's local start date. */
export function gpxFileName(ride: Pick<GpxRide, "id" | "name" | "startDateLocal">): string {
  const d = parseLocalDate(ride.startDateLocal);
  const date = `${d.year}-${String(d.month).padStart(2, "0")}-${String(d.day).padStart(2, "0")}`;
  return `${date}-${slug(ride.name)}-${ride.id}.gpx`;
}
