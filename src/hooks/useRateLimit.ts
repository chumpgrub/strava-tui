import { useEffect, useState, useSyncExternalStore } from "react";
import { effectiveUsage, type RateLimiter, type Snapshot } from "../api/rateLimit.js";

/** Current effective rate-limit usage; re-evaluated on change and every 30s (window rollover). */
export function useRateLimit(limiter: RateLimiter, clock: () => Date): Snapshot | undefined {
  const raw = useSyncExternalStore(limiter.subscribe, limiter.getSnapshot);
  const [, tick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 30_000);
    t.unref?.();
    return () => clearInterval(t);
  }, []);
  return raw && effectiveUsage(raw, clock());
}
