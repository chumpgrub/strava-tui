import { Box, Text } from "ink";
import { distanceSplits, type Split } from "../../analysis/splits.js";
import { BLANK, type Cell, type Column, DataTable, fitColumns, MISSING } from "../../components/DataTable.js";
import type { Units } from "../../config.js";
import type { CachedLap } from "../../db/repo.js";
import { distance, distanceUnit, duration, elevation, speed } from "../../format.js";
import type { RideDetailState } from "../../hooks/useRideDetail.js";
import { isIndoor } from "../../ride.js";
import { pending } from "./common.js";

export type LapsView = "laps" | "splits";

type LapId = "n" | "distance" | "time" | "speed" | "elevation" | "hr" | "power";
type SplitId = "n" | "distance" | "time" | "speed" | "elevation" | "hr";

const LAP_COLUMNS: Column<LapId>[] = [
  { id: "n", title: "Lap", width: 4, align: "right" },
  { id: "distance", title: "Dist", width: 9, align: "right" },
  { id: "time", title: "Time", width: 8, align: "right" },
  { id: "speed", title: "Speed", width: 10, align: "right" },
  { id: "elevation", title: "Elev", width: 9, align: "right" },
  { id: "hr", title: "HR", width: 4, align: "right" },
  { id: "power", title: "Power", width: 6, align: "right" },
];
const SPLIT_COLUMNS: Column<SplitId>[] = [
  { id: "n", title: "#", width: 4, align: "right" },
  { id: "distance", title: "Dist", width: 9, align: "right" },
  { id: "time", title: "Time", width: 8, align: "right" },
  { id: "speed", title: "Speed", width: 10, align: "right" },
  { id: "elevation", title: "Elev ±", width: 9, align: "right" },
  { id: "hr", title: "HR", width: 4, align: "right" },
];

/** Rows (above the table body) this tab uses besides the table rows. */
export const LAPS_OVERHEAD = 2;

export const splitUnitM = (units: Units) => (units === "imperial" ? 1609.344 : 1000);

export function splitsFor(rd: RideDetailState, units: Units): Split[] {
  const d = rd.stream("distance");
  const t = rd.stream("time");
  if (!d || !t) return [];
  return distanceSplits({
    distance: d,
    time: t,
    unitM: splitUnitM(units),
    altitude: rd.stream("altitude"),
    heartrate: rd.stream("heartrate"),
    moving: rd.stream("moving"),
  });
}

const opt = (v: number | null, f: (n: number) => string): Cell => (v === null ? MISSING : { text: f(v) });

function signedElevation(m: number, units: Units): string {
  const text = elevation(Math.abs(m), units);
  return Math.round(units === "imperial" ? m * 3.28084 : m) === 0 ? text : `${m > 0 ? "+" : "−"}${text}`;
}

function lapRows(laps: readonly CachedLap[], units: Units, indoor: boolean): Record<LapId, Cell>[] {
  // Numbered by position: Strava's lap_index starts at 0 for some devices and 1 for others.
  return laps.map((l, i) => ({
    n: { text: String(i + 1) },
    distance: opt(l.distanceM, (m) => distance(m, units)),
    time: opt(l.movingTimeS, duration),
    speed: opt(l.avgSpeedMps, (v) => speed(v, units)),
    elevation: opt(l.elevationGainM, (m) => elevation(m, units)),
    hr: opt(l.avgHr, (v) => String(Math.round(v))),
    power: indoor ? opt(l.avgWatts, (w) => `${Math.round(w)} W`) : BLANK,
  }));
}

function splitRows(splits: readonly Split[], units: Units): Record<SplitId, Cell>[] {
  return splits.map((s) => ({
    n: { text: String(s.index) },
    distance: { text: distance(s.distanceM, units) },
    time: { text: duration(s.timeS) },
    speed: opt(s.avgSpeedMps, (v) => speed(v, units)),
    elevation: opt(s.elevationChangeM, (m) => signedElevation(m, units)),
    hr: opt(s.avgHr, (v) => String(Math.round(v))),
  }));
}

export function Laps(props: {
  rd: RideDetailState;
  units: Units;
  width: number;
  height: number;
  view: LapsView;
  splits: readonly Split[];
  selectedIndex: number;
  offset: number;
}) {
  const { data, loading, status } = props.rd;
  if (!data) return null;
  const title =
    props.view === "laps" ? "Laps" : `Splits (${distanceUnit(props.units)})`;
  const header = (
    <Text>
      <Text bold>{title}</Text>
      <Text dimColor>
        {"  "}
        <Text color="cyan">s</Text> {props.view === "laps" ? "shows splits" : "shows laps"}
      </Text>
    </Text>
  );
  const bodyHeight = Math.max(1, props.height - LAPS_OVERHEAD);

  let body: React.ReactNode;
  if (props.view === "laps") {
    body = pending(data.detail !== null, loading, status.error);
    if (!body) {
      const indoor = isIndoor(data.ride);
      const cols = indoor ? LAP_COLUMNS : LAP_COLUMNS.filter((c) => c.id !== "power");
      body =
        data.laps.length === 0 ? (
          <Text dimColor>No laps recorded.</Text>
        ) : (
          <DataTable
            fitted={fitColumns(cols, [], props.width, 0)}
            rows={lapRows(data.laps, props.units, indoor)}
            selectedIndex={props.selectedIndex}
            offset={props.offset}
            height={bodyHeight}
          />
        );
    }
  } else {
    body = pending(data.streamsFetchedAt !== null, loading, status.error);
    if (!body) {
      body =
        props.splits.length === 0 ? (
          <Text dimColor>No splits are available for this ride (it has no distance data).</Text>
        ) : (
          <DataTable
            fitted={fitColumns(SPLIT_COLUMNS, [], props.width, 0)}
            rows={splitRows(props.splits, props.units)}
            selectedIndex={props.selectedIndex}
            offset={props.offset}
            height={bodyHeight}
          />
        );
    }
  }
  return (
    <Box flexDirection="column">
      {header}
      {body}
    </Box>
  );
}
