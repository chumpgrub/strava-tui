import { Text } from "ink";
import { FRAME, Frame } from "../../components/Frame.js";
import { BLANK, type Cell, type Column, DataTable, fitColumns, MISSING } from "../../components/DataTable.js";
import type { Units } from "../../config.js";
import type { CachedEffort } from "../../db/repo.js";
import { distance, duration } from "../../format.js";
import type { RideDetailState } from "../../hooks/useRideDetail.js";
import { isIndoor } from "../../ride.js";
import { pending } from "./common.js";

type Id = "badge" | "name" | "distance" | "grade" | "time" | "hr" | "power";

const COLUMNS: Column<Id>[] = [
  { id: "badge", title: "", width: 9, align: "left" },
  { id: "name", title: "Segment", width: 0, align: "left" },
  { id: "distance", title: "Dist", width: 8, align: "right" },
  { id: "grade", title: "Grade", width: 6, align: "right" },
  { id: "time", title: "Time", width: 8, align: "right" },
  { id: "hr", title: "HR", width: 4, align: "right" },
  { id: "power", title: "Power", width: 6, align: "right" },
];
const DROP: Id[] = ["power", "hr", "grade"];

const PR_LABEL: Record<number, string> = { 1: "PR", 2: "2nd", 3: "3rd" };

export function badge(e: Pick<CachedEffort, "prRank" | "komRank">): string {
  const parts: string[] = [];
  if (e.prRank !== null && PR_LABEL[e.prRank]) parts.push(PR_LABEL[e.prRank]!);
  if (e.komRank !== null && e.komRank >= 1 && e.komRank <= 10) parts.push(`🏆 ${e.komRank}`);
  return parts.join(" ");
}

/** Rows this tab uses besides the efforts: the frame and the table header. */
export const SEGMENT_OVERHEAD = FRAME + 1;

/** PRs as Strava counts them: efforts with a PR rank of 1 (2nd and 3rd are badged, not counted). */
export const prCount = (efforts: readonly Pick<CachedEffort, "prRank">[]): number => efforts.filter((e) => e.prRank === 1).length;

/** `3 PRs`, `1 PR`. */
export const prLabel = (n: number): string => `${n} ${n === 1 ? "PR" : "PRs"}`;

/** `Segments · 14 · 3 PRs`. */
export function segmentsTitle(efforts: readonly Pick<CachedEffort, "prRank">[]): string {
  return `Segments · ${efforts.length} · ${prLabel(prCount(efforts))}`;
}

export function Segments(props: {
  rd: RideDetailState;
  units: Units;
  width: number;
  height: number;
  selectedIndex: number;
  offset: number;
}) {
  const { data, loading, status } = props.rd;
  if (!data) return null;
  const wait = pending(data.detail !== null, loading, status.error);
  if (wait) return wait;
  if (data.efforts.length === 0) return <Text>This ride has no segments.</Text>;

  const indoor = isIndoor(data.ride);
  const columns = indoor ? COLUMNS : COLUMNS.filter((c) => c.id !== "power");
  const fitted = fitColumns(columns, DROP, props.width - FRAME);
  const opt = (v: number | null, f: (n: number) => string): Cell => (v === null ? MISSING : { text: f(v) });
  const rows = data.efforts.map((e): Record<Id, Cell> => {
    const b = badge(e);
    return {
      badge: b ? { text: b, color: "#fc4c02" } : BLANK,
      name: { text: e.name },
      distance: opt(e.distanceM, (m) => distance(m, props.units)),
      grade: opt(e.avgGrade, (g) => `${g.toFixed(1)}%`),
      time: opt(e.elapsedTimeS, duration),
      hr: opt(e.avgHr, (v) => String(Math.round(v))),
      power: indoor ? opt(e.avgWatts, (w) => `${Math.round(w)} W`) : BLANK,
    };
  });
  return (
    <Frame title={segmentsTitle(data.efforts)} width={props.width}>
      <DataTable
        fitted={fitted}
        rows={rows}
        selectedIndex={props.selectedIndex}
        offset={props.offset}
        height={Math.max(1, props.height - SEGMENT_OVERHEAD)}
      />
    </Frame>
  );
}
