import { useEffect, useState } from "react";
import { isStravaError } from "../api/errors.js";
import type { CachedAthlete } from "../db/repo.js";
import type { Services } from "../services.js";

export interface AthleteState {
  athlete?: { id: number; firstname: string; lastname: string };
  loading: boolean;
  offline: boolean;
  error?: string;
}

const pick = (a: CachedAthlete | undefined) =>
  a && { id: a.id, firstname: a.firstname, lastname: a.lastname };

/** Cached athlete immediately, then refreshed from Strava in the background. */
export function useAthlete(services: Pick<Services, "repo" | "client" | "tokenStore">): AthleteState {
  const [state, setState] = useState<AthleteState>(() => {
    const id = services.tokenStore.read()?.athleteId;
    const cached = pick(id === undefined ? undefined : services.repo.getAthlete(id));
    return { athlete: cached, loading: !cached, offline: false };
  });

  useEffect(() => {
    let cancelled = false;
    // Zones are independent: a failure keeps the cached ones and doesn't mark the athlete offline.
    services.client
      .getZones({ priority: "interactive" })
      .then((z) => services.repo.saveZones(z))
      .catch(() => undefined);
    services.client
      .getAthlete({ priority: "interactive" })
      .then((a) => {
        services.repo.saveAthlete(a);
        if (!cancelled) setState({ athlete: { id: a.id, firstname: a.firstname, lastname: a.lastname }, loading: false, offline: false });
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setState((s) => ({
          ...s,
          loading: false,
          offline: isStravaError(err, "network"),
          error: isStravaError(err, "network") ? undefined : (err as Error).message,
        }));
      });
    return () => {
      cancelled = true;
    };
  }, [services]);

  return state;
}
