import { Box, Text } from "ink";
import type { Snapshot } from "../api/rateLimit.js";
import { budgetPair } from "../api/rateLimit.js";
import { grouped, relativeTime } from "../format.js";
import type { SyncState } from "../sync/engine.js";

const hhmm = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

/** "just now" under a minute, else "4m ago". Never in the future. */
function ago(iso: string, now: Date): string {
  const t = new Date(iso);
  return now.getTime() - t.getTime() < 60_000 ? "just now" : relativeTime(t, now);
}

function SyncStatus(props: { sync: SyncState; now: Date }) {
  const { sync, now } = props;
  const last = sync.lastSuccessAt ? `synced ${ago(sync.lastSuccessAt, now)}` : "never synced";
  switch (sync.status) {
    case "syncing":
      return (
        <Text color="cyan">
          {" "}
          · syncing {sync.phase ?? ""} · {grouped(sync.stored)} rides
        </Text>
      );
    case "paused":
      return (
        <Text color="yellow">
          {" "}
          · sync paused until {sync.until ? hhmm(sync.until) : "later"} · {last}
        </Text>
      );
    case "error": {
      const e = sync.error;
      // network errors show as the offline indicator instead
      const label =
        e?.kind === "network"
          ? undefined
          : e?.kind === "rate_limited"
            ? `rate limited until ${e.resetAt ? hhmm(e.resetAt) : "later"}`
            : e?.kind === "not_signed_in" || e?.kind === "unauthorized"
              ? "not signed in: run strava-tui auth"
              : "sync failed";
      return (
        <Text>
          {label && <Text color="red"> · {label}</Text>}
          <Text dimColor> · {last}</Text>
        </Text>
      );
    }
    default:
      return <Text dimColor> · {last}</Text>;
  }
}

export function StatusBar(props: { usage?: Snapshot; offline: boolean; error?: string; sync?: SyncState; now?: Date }) {
  const pair = props.usage && budgetPair(props.usage);
  const usage = pair
    ? `API 15m ${pair.short.usage}/${pair.short.limit} · day ${pair.daily.usage}/${pair.daily.limit}`
    : "API usage: —";
  const offline = props.offline || props.sync?.error?.kind === "network";
  return (
    <Box borderStyle="single" borderTop borderBottom={false} borderLeft={false} borderRight={false} paddingX={1}>
      <Box flexGrow={1}>
        <Text wrap="truncate-end">
          <Text dimColor>{usage}</Text>
          {props.usage?.lockedUntil && <Text color="red"> · rate limited</Text>}
          {offline && <Text color="yellow"> · offline</Text>}
          {props.sync && <SyncStatus sync={props.sync} now={props.now ?? new Date()} />}
          {props.error && <Text color="red"> · {props.error}</Text>}
        </Text>
      </Box>
      <Text dimColor>? help · q quit</Text>
    </Box>
  );
}
