import { Spinner } from "@inkjs/ui";
import { Text } from "ink";
import { isStravaError } from "../../api/errors.js";
import type { Units } from "../../config.js";
import { ACCENT } from "../../render/palette.js";
import { type ChartData, readoutAt } from "./chartData.js";

const hhmm = (d: Date) => `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;

/** Why a fetch failed, in a few words. */
export function failureReason(err: unknown): string {
  if (isStravaError(err)) {
    switch (err.kind) {
      case "network":
        return "you're offline";
      case "rate_limited":
        return err.resetAt ? `the Strava rate limit is reached until ${hhmm(err.resetAt)}` : "the Strava rate limit is reached";
      case "budget_exhausted":
        return "the rate-limit budget is low";
      case "not_signed_in":
      case "unauthorized":
        return "you're not signed in (run strava-tui auth)";
      case "forbidden":
        return "Strava denied access";
      case "server_error":
        return "Strava had a server error";
      default:
        return err.message;
    }
  }
  return err instanceof Error ? err.message : String(err);
}

/**
 * What a tab shows while data it needs isn't cached: a spinner while fetching,
 * or the reason it failed. Null when the data is there.
 */
export function pending(have: boolean, loading: boolean, error: unknown): React.ReactNode {
  if (have) return null;
  if (error !== undefined && !loading) {
    return (
      <Text>
        Couldn't load the ride detail because {failureReason(error)}.{" "}
        <Text dimColor>
          Press <Text color="cyan">r</Text> to retry.
        </Text>
      </Text>
    );
  }
  return <Spinner label="Loading ride detail…" />;
}

export function Muted(props: { children: React.ReactNode }) {
  return <Text dimColor>{props.children}</Text>;
}

/** The readout line at the chart cursor: distance, time, then each series' value. Shared by the Charts and Map tabs. */
export function Readout(props: { chart: ChartData; cursor: number; units: Units }) {
  const readout = readoutAt(props.chart, props.cursor, props.units);
  return (
    <Text wrap="truncate-end">
      <Text color={ACCENT}>▸ </Text>
      {readout.map((e, i) => (
        <Text key={e.label}>
          {i > 0 ? <Text dimColor> · </Text> : null}
          {e.value === null ? <Text dimColor>—</Text> : <Text bold={i < 2}>{e.value}</Text>}
        </Text>
      ))}
    </Text>
  );
}
