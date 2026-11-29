import { useMemo } from "react";
import type { CachedGear, FeedRide, Repo } from "../db/repo.js";

/** Cached rides (newest first) and bikes, re-read whenever `version` changes. */
export function useFeedRides(repo: Repo, version: unknown): { rides: FeedRide[]; gear: CachedGear[] } {
  return useMemo(() => ({ rides: repo.listFeedRides(), gear: repo.listGear() }), [repo, version]);
}
