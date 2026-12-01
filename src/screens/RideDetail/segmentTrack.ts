/**
 * A segment from the cache: an effort's part of its ride's route, and the
 * segment's elevation profile from its best-recorded effort, cut from the
 * rides' streams by the efforts' start and end sample indices.
 */
import { useEffect, useMemo, useState } from "react";
import type { StreamValues } from "../../api/types.js";
import type { Repo, SegmentEffortRow } from "../../db/repo.js";
import { type Route, pointAt, routeFor } from "../../render/map.js";
import type { DetailService } from "../../sync/detail.js";

export interface SegmentProfile {
  /** Metres from the segment's start. */
  x: number[];
  /** Metres above (or below) the segment's start, one per x. */
  y: number[];
}

export type SegmentTrack =
  /** The ride's streams were never fetched. */
  | { kind: "uncached" }
  /** The effort's indices are missing or don't fit the ride's streams. */
  | { kind: "unplaced" }
  | {
      kind: "ok";
      /** The whole ride's route, matched to samples; null without GPS in the segment. */
      route: Route | null;
      from: number;
      to: number;
    };

const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

const placed = (from: number | null, to: number | null): from is number => from !== null && to !== null && from >= 0 && from <= to;

/** The effort's part of its ride's route; reads only `latlng`. */
export function segmentTrack(
  effort: Pick<SegmentEffortRow, "startIndex" | "endIndex">,
  streamsFetched: boolean,
  read: (type: "latlng") => StreamValues["latlng"] | undefined,
): SegmentTrack {
  if (!streamsFetched) return { kind: "uncached" };
  const from = effort.startIndex;
  const to = effort.endIndex;
  if (!placed(from, to) || to === null) return { kind: "unplaced" };
  const latlng = read("latlng");
  if (latlng && to >= latlng.length) return { kind: "unplaced" };
  let route = latlng ? routeFor({ latlng }) : null;
  if (route) {
    let any = false;
    for (let i = from; i <= to && !any; i++) any = pointAt(route, i) !== null;
    if (!any) route = null;
  }
  return { kind: "ok", route, from, to };
}

type ProfileEffort = Pick<SegmentEffortRow, "id" | "activityId" | "startIndex" | "endIndex" | "distanceM" | "startDateLocal">;

/** Samples per metre over the segment: how finely the effort's ride recorded it. */
function density(e: ProfileEffort): number {
  if (!placed(e.startIndex, e.endIndex) || e.endIndex === null || !e.distanceM || e.distanceM <= 0) return 0;
  return (e.endIndex - e.startIndex + 1) / e.distanceM;
}

/**
 * The segment's elevation profile, from one effort: the one with the most
 * samples per metre whose ride has altitude and distance there (the newest on
 * a tie). Altitude is relative to the segment's start. Null when no effort
 * has the data. Reads streams only down the ranking until one works.
 */
export function segmentProfile(
  efforts: readonly ProfileEffort[],
  read: <K extends "altitude" | "distance">(activityId: number, type: K) => StreamValues[K] | undefined,
): SegmentProfile | null {
  const ranked = efforts
    .map((e) => ({ e, d: density(e) }))
    .filter((r) => r.d > 0)
    .sort((a, b) => b.d - a.d || (b.e.startDateLocal ?? "").localeCompare(a.e.startDateLocal ?? ""));
  for (const { e } of ranked) {
    const from = e.startIndex!;
    const to = e.endIndex!;
    const altitude = read(e.activityId, "altitude");
    const distance = read(e.activityId, "distance");
    if (!altitude || !distance || to >= altitude.length || to >= distance.length) continue;
    const x: number[] = [];
    const y: number[] = [];
    let d0: number | null = null;
    let a0: number | null = null;
    for (let i = from; i <= to; i++) {
      const d = distance[i];
      const a = altitude[i];
      if (!finite(d) || !finite(a)) continue;
      d0 ??= d;
      a0 ??= a;
      x.push(d - d0);
      y.push(a - a0);
    }
    if (x.length >= 2) return { x, y };
  }
  return null;
}

/** The segment's profile from the cache, re-read when the efforts are (a fetch finishing, say). */
export function useSegmentProfile(repo: Pick<Repo, "readStream">, efforts: readonly ProfileEffort[] | null): SegmentProfile | null {
  return useMemo(() => (efforts ? segmentProfile(efforts, (id, type) => repo.readStream(id, type)) : null), [repo, efforts]);
}

/**
 * The selected effort's route slice, re-read when the detail service
 * reports a fetch for the effort's ride (its streams arriving, say).
 */
export function useSegmentTrack(
  repo: Pick<Repo, "getActivityDetail" | "readStream">,
  detail: Pick<DetailService, "subscribe">,
  effort: SegmentEffortRow | undefined,
): SegmentTrack | null {
  const activityId = effort?.activityId;
  const [version, setVersion] = useState(0);
  useEffect(() => {
    if (activityId === undefined) return;
    return detail.subscribe((id) => {
      if (id === activityId) setVersion((v) => v + 1);
    });
  }, [detail, activityId]);
  return useMemo(() => {
    if (!effort) return null;
    const fetched = repo.getActivityDetail(effort.activityId)?.streamsFetchedAt != null;
    return segmentTrack(effort, fetched, (type) => repo.readStream(effort.activityId, type));
  }, [repo, effort?.id, effort?.activityId, effort?.startIndex, effort?.endIndex, version]);
}
