import { useSyncExternalStore } from "react";
import type { SyncEngine, SyncState } from "../sync/engine.js";

export function useSync(engine: Pick<SyncEngine, "subscribe" | "getState">): SyncState {
  return useSyncExternalStore(engine.subscribe, engine.getState);
}
