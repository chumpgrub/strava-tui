import { Box, Text } from "ink";
import { useEffect, useMemo, useState } from "react";
import { BrailleView } from "../../components/BrailleView.js";
import { BLANK, type Cell, type Column, DataTable, fitColumns, MISSING } from "../../components/DataTable.js";
import type { Units } from "../../config.js";
import type { Repo, SegmentEffortRow } from "../../db/repo.js";
import { distance, duration, grouped, rideDate } from "../../format.js";
import { GUTTER, axisRow, plotChart, xToCell } from "../../render/chart.js";
import { ACCENT } from "../../render/palette.js";
import { isIndoor } from "../../ride.js";
import type { DetailService } from "../../sync/detail.js";
import { COALESCE_MS } from "../Fitness/Fitness.js";
import { dateTicks } from "../Fitness/fitnessData.js";
import { AxisRow } from "./Charts.js";
import { Muted } from "./common.js";
import { badge } from "./Segments.js";
import type { SegmentHistory as History } from "./historyData.js";

/** Header, summary line and the table's header row. */
const FIXED_ROWS = 3;
const MAX_CHART_ROWS = 8;
const MIN_CHART_ROWS = 3;
const MIN_TABLE_ROWS = 3;

export interface HistoryLayout {
  /** Chart rows (plus one axis row), or 0 when there's no chart. */
  chartRows: number;
  /** The "a chart needs at least two efforts" note. */
  note: boolean;
  /** Effort rows the table shows. */
  tableRows: number;
}

/**
 * Split `height` between the chart and the table: the chart gets up to 8 rows
 * and is left out when it would leave fewer than three table rows.
 */
export function historyLayout(height: number, timed: number): HistoryLayout {
  const avail = height - FIXED_ROWS;
  if (timed < 2) return { chartRows: 0, note: true, tableRows: Math.max(1, avail - 1) };
  const chartRows = Math.min(MAX_CHART_ROWS, avail - 1 - MIN_TABLE_ROWS);
  if (chartRows < MIN_CHART_ROWS) return { chartRows: 0, note: false, tableRows: Math.max(1, avail) };
  return { chartRows, note: false, tableRows: avail - chartRows - 1 };
}

export interface SegmentEfforts {
  efforts: SegmentEffortRow[];
  /** Rides with detail cached, of all cached rides. */
  progress: { fetched: number; total: number };
}

const NONE: SegmentEfforts = { efforts: [], progress: { fetched: 0, total: 0 } };

/**
 * A segment's cached efforts and the detail coverage, re-read when any ride's
 * fetch status changes (a saved detail included), at most every 250 ms.
 */
export function useSegmentEfforts(repo: Repo, detail: Pick<DetailService, "subscribe">, segmentId: number | null): SegmentEfforts {
  const [version, setVersion] = useState(0);
  useEffect(() => {
    if (segmentId === null) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const off = detail.subscribe(() => {
      timer ??= setTimeout(() => {
        timer = null;
        setVersion((v) => v + 1);
      }, COALESCE_MS);
    });
    return () => {
      off();
      if (timer) clearTimeout(timer);
    };
  }, [detail, segmentId]);
  return useMemo(
    () => (segmentId === null ? NONE : { efforts: repo.segmentEfforts(segmentId), progress: repo.detailProgress() }),
    [repo, segmentId, version],
  );
}

type Id = "star" | "date" | "ride" | "time" | "hr" | "power" | "badge";

const COLUMNS: Column<Id>[] = [
  { id: "star", title: "", width: 1, align: "left" },
  { id: "date", title: "Date", width: 11, align: "left" },
  { id: "ride", title: "Ride", width: 0, align: "left" },
  { id: "time", title: "Time", width: 8, align: "right" },
  { id: "hr", title: "HR", width: 4, align: "right" },
  { id: "power", title: "Power", width: 6, align: "right" },
  { id: "badge", title: "", width: 9, align: "left" },
];
const DROP: Id[] = ["power", "hr"];

export function SegmentHistory(props: {
  history: History;
  progress: { fetched: number; total: number };
  selectedIndex: number;
  offset: number;
  units: Units;
  now: Date;
  width: number;
  height: number;
}) {
  const { history: h, units } = props;
  const layout = historyLayout(props.height, h.timed);
  const selected = h.rows[props.selectedIndex];
  const plotColumns = props.width - GUTTER;

  const plot = useMemo(
    () =>
      h.chart && layout.chartRows > 0
        ? plotChart({ x: h.chart.x, y: h.chart.y }, { columns: props.width, rows: layout.chartRows, kind: "line", color: ACCENT, xRange: h.chart.range, formatY: duration })
        : null,
    [h.chart, layout.chartRows, props.width],
  );

  if (!h.header) return <Text>No cached efforts on this segment.</Text>;

  const missing = props.progress.total - props.progress.fetched;
  const n = h.rows.length;
  const header = h.header;

  const anyIndoor = h.rows.some(isIndoor);
  const columns = anyIndoor ? COLUMNS : COLUMNS.filter((c) => c.id !== "power");
  const fitted = fitColumns(columns, DROP, props.width);
  const opt = (v: number | null, f: (n: number) => string): Cell => (v === null ? MISSING : { text: f(v) });
  const rows = h.rows.map((e): Record<Id, Cell> => {
    const b = badge(e);
    return {
      star: e === h.fastest ? { text: "★", color: ACCENT } : BLANK,
      date: e.startDateLocal ? { text: rideDate(e.startDateLocal, props.now) } : MISSING,
      ride: { text: e.rideName },
      time: opt(e.elapsedTimeS, duration),
      hr: opt(e.avgHr, (v) => String(Math.round(v))),
      power: isIndoor(e) ? opt(e.avgWatts, (w) => `${Math.round(w)} W`) : BLANK,
      badge: b ? { text: b, color: "#fc4c02" } : BLANK,
    };
  });

  let chart: React.ReactNode = null;
  if (layout.note) {
    chart = <Muted>A chart needs at least two efforts with a time.</Muted>;
  } else if (h.chart && plot?.fits && !plot.empty) {
    const at = selected ? h.chart.ids.indexOf(selected.id) : -1;
    const col = at >= 0 ? xToCell(h.chart.x[at]!, h.chart.range, plotColumns) : undefined;
    const ticks = dateTicks(h.chart.range, plotColumns);
    chart = (
      <Box flexDirection="column">
        <BrailleView cells={plot.cells} gutter={plot.gutter} overlay={col} />
        {col !== undefined ? (
          <AxisRow unit="" row={axisRow(ticks, plotColumns, col)} col={col} />
        ) : (
          <Text dimColor wrap="truncate">
            {" ".repeat(GUTTER)}
            {axisRow(ticks, plotColumns)}
          </Text>
        )}
      </Box>
    );
  }

  return (
    <Box flexDirection="column">
      <Text wrap="truncate-end">
        <Text bold>{header.name}</Text>
        {header.distanceM !== null ? <Text dimColor> · {distance(header.distanceM, units)}</Text> : null}
        {header.avgGrade !== null ? <Text dimColor> · {header.avgGrade.toFixed(1)}%</Text> : null}
      </Text>
      <Text wrap="truncate-end">
        {n} {n === 1 ? "effort" : "efforts"}
        {h.fastest ? (
          <>
            <Text dimColor> · </Text>
            <Text color={ACCENT}>★</Text> fastest {duration(h.fastest.elapsedTimeS!)}
            {h.fastest.startDateLocal ? ` on ${rideDate(h.fastest.startDateLocal, props.now)}` : ""}
          </>
        ) : null}
        {missing > 0 ? (
          <Text dimColor>
            {" "}
            · {grouped(missing)} {missing === 1 ? "ride" : "rides"} not loaded yet
          </Text>
        ) : null}
      </Text>
      {chart}
      <DataTable fitted={fitted} rows={rows} selectedIndex={props.selectedIndex} offset={props.offset} height={layout.tableRows} />
    </Box>
  );
}
