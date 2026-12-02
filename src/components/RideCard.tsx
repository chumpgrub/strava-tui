import { Box, Text } from "ink";
import { useMemo } from "react";
import type { Units } from "../config.js";
import type { CachedActivity, Repo } from "../db/repo.js";
import { cardLines, type Part } from "../feed/card.js";
import { drawRoute, type Route, routeFor } from "../render/map.js";
import { BrailleView } from "./BrailleView.js";
import { FRAME, Frame } from "./Frame.js";

export interface RideCardData {
  activity: CachedActivity;
  route: Route | null;
}

/**
 * The selected ride's cached row and its route from the summary polyline, read
 * once per ride (and again when `version` changes, after a sync).
 */
export function useRideCard(repo: Pick<Repo, "getActivity">, id: number | undefined, version?: unknown): RideCardData | null {
  return useMemo(() => {
    if (id === undefined) return null;
    const activity = repo.getActivity(id);
    if (!activity) return null;
    return { activity, route: routeFor({ summaryPolyline: activity.summaryPolyline }) };
  }, [repo, id, version]);
}

function Line(props: { parts: readonly Part[] }) {
  return (
    <Text wrap="truncate-end">
      {" "}
      {props.parts.map((p, i) => (
        <Text key={i} dimColor={p.muted}>
          {p.text}
        </Text>
      ))}
    </Text>
  );
}

/**
 * The ride card: the selected ride's name as the title, three lines of
 * numbers, and below them its route fitted to `mapRows` rows (a muted note
 * when it has none, so the space doesn't jump as the selection moves).
 */
export function RideCard(props: {
  card: RideCardData | null;
  gearName: (id: string) => string | null;
  units: Units;
  now: Date;
  width: number;
  mapRows: number;
}) {
  const { card, width, mapRows } = props;
  const inner = Math.max(1, width - FRAME);
  const map = useMemo(
    () => (card?.route && mapRows > 0 ? drawRoute(card.route, { columns: inner, rows: mapRows, viewport: null }) : null),
    [card, inner, mapRows],
  );
  if (!card) {
    return (
      <Frame title="Ride" width={width}>
        <Box flexDirection="column" height={3 + mapRows}>
          <Text dimColor> No ride selected.</Text>
        </Box>
      </Frame>
    );
  }
  const a = card.activity;
  const lines = cardLines(a, a.gearId ? props.gearName(a.gearId) : null, props.units, props.now);
  return (
    <Frame title={a.name} width={width}>
      {lines.map((parts, i) => (
        <Line key={i} parts={parts} />
      ))}
      {mapRows > 0 ? (
        <Box flexDirection="column" height={mapRows}>
          {map?.fits ? <BrailleView cells={map.cells} /> : <Text dimColor> no route</Text>}
        </Box>
      ) : null}
    </Frame>
  );
}
