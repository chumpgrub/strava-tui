import { useEffect, useMemo, useState } from "react";
import type { StreamType, StreamValues } from "../api/types.js";
import type { CachedRideDetail, Repo } from "../db/repo.js";
import type { DetailService, DetailStatus } from "../sync/detail.js";

export interface RideDetailState {
  data: CachedRideDetail | undefined;
  status: DetailStatus;
  loading: boolean;
  /** Decoded stream values, read from the cache on first use. */
  stream: <K extends StreamType>(type: K) => StreamValues[K] | undefined;
}

/** A ride's cached detail, fetched on open and re-read whenever the detail service updates it. */
export function useRideDetail(id: number, deps: { repo: Repo; detail: DetailService }): RideDetailState {
  const { repo, detail } = deps;
  const [version, setVersion] = useState(0);

  useEffect(() => detail.subscribe((rid) => rid === id && setVersion((v) => v + 1)), [detail, id]);
  useEffect(() => {
    void detail.ensure(id);
  }, [detail, id]);

  const data = useMemo(() => repo.getActivityDetail(id), [repo, id, version]);
  const stream = useMemo(() => {
    const cache = new Map<StreamType, unknown>();
    return <K extends StreamType>(type: K): StreamValues[K] | undefined => {
      if (!cache.has(type)) cache.set(type, data?.streamTypes.includes(type) ? repo.readStream(id, type) : undefined);
      return cache.get(type) as StreamValues[K] | undefined;
    };
  }, [repo, id, data]);

  return { data, status: detail.getStatus(id), loading: detail.isLoading(id), stream };
}
