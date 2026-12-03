import { Box, Text } from "ink";
import { useEffect, useMemo, useState } from "react";
import { BrailleView } from "../../components/BrailleView.js";
import { BLANK, type Cell, type Column, DataTable, fitColumns, MISSING } from "../../components/DataTable.js";
import { FRAME, Frame } from "../../components/Frame.js";
import type { Units } from "../../config.js";
import type { Repo, SegmentEffortRow } from "../../db/repo.js";
import { distance, duration, elevation, grouped, rideDate } from "../../format.js";
import { barCells, barMiddle, barStart, barWidth } from "../../render/bars.js";
import { GUTTER, type Tick, axisRow, plotChart } from "../../render/chart.js";
import { drawRoute, framing } from "../../render/map.js";
import { ACCENT, ROUTE_DIM, SERIES_COLORS } from "../../render/palette.js";
import { isIndoor } from "../../ride.js";
import type { DetailService } from "../../sync/detail.js";
import { COALESCE_MS } from "../Fitness/Fitness.js";
import { AxisRow } from "./Charts.js";
import { Muted } from "./common.js";
import { badge } from "./Segments.js";
import { type SegmentHistory as History, barHeight, chartWindow } from "./historyData.js";
import type { SegmentProfile, SegmentTrack } from "./segmentTrack.js";

/** Header, summary line and the table's header row. */
const FIXED_ROWS = 3;
const MAX_CHART_ROWS = 8;
const MIN_CHART_ROWS = 3;
const MIN_TABLE_ROWS = 3;

export interface HistoryLayout {
  /** Chart rows: the `★` row and the bar rows (plus one axis row), or 0 when there's no chart. */
  chartRows: number;
  /** The "a chart needs at least two efforts" note. */
  note: boolean;
  /** Effort rows the table shows. */
  tableRows: number;
  /** A blank line between the summary and the frames below it. */
  topGap: boolean;
  /** A blank line between the chart's axis row and the table's header row. */
  chartGap: boolean;
}

type Split = Omit<HistoryLayout, "topGap" | "chartGap">;

/** The split without blank lines: the chart gets up to 8 rows, and is left out when it would leave fewer than three table rows. */
function split(height: number, timed: number): Split {
  const avail = height - FIXED_ROWS;
  if (timed < 2) return { chartRows: 0, note: true, tableRows: Math.max(1, avail - 1) };
  const chartRows = Math.min(MAX_CHART_ROWS, avail - 1 - MIN_TABLE_ROWS);
  if (chartRows < MIN_CHART_ROWS) return { chartRows: 0, note: false, tableRows: Math.max(1, avail) };
  return { chartRows, note: false, tableRows: avail - chartRows - 1 };
}

/** Spacings tried in order: both blank lines, then only the one above the frames. */
const SPACINGS = [
  { topGap: true, chartGap: true },
  { topGap: true, chartGap: false },
];

/**
 * Split `height` between the chart and the table: the chart gets up to 8 rows
 * (the `★` row and up to 7 bar rows) and is left out when it would leave fewer
 * than three table rows. A blank line above the frames, and one between the
 * chart and the table, are added only while the chart keeps its full 8 rows
 * (the chart's goes first); without a chart, the top one only while the table
 * keeps three rows.
 */
export function historyLayout(height: number, timed: number): HistoryLayout {
  if (timed < 2) {
    const gapped = split(height - 1, timed);
    if (gapped.tableRows >= MIN_TABLE_ROWS) return { ...gapped, topGap: true, chartGap: false };
    return { ...split(height, timed), topGap: false, chartGap: false };
  }
  for (const s of SPACINGS) {
    const gapped = split(height - Number(s.topGap) - Number(s.chartGap), timed);
    if (gapped.chartRows === MAX_CHART_ROWS) return { ...gapped, ...s };
  }
  return { ...split(height, timed), topGap: false, chartGap: false };
}

/** Rows above the panel: the header and the summary line. */
const PANEL_TOP_ROWS = 2;
const PANEL_MIN_COLUMNS = 24;
const PANEL_MAX_COLUMNS = 40;
/** Columns the chart and table keep beside the panel, or the panel is left out. */
const MIN_LEFT_COLUMNS = 50;
const PANEL_GAP = 1;

export { FRAME };

const MIN_MAP_ROWS = 6;
const MIN_PROFILE_ROWS = 3;
const MAX_PROFILE_ROWS = 5;

export interface PanelLayout {
  /** Panel columns, or 0 when there's no panel. */
  columns: number;
  /** Columns for the chart and the table. */
  left: number;
  /** Profile rows inside its border, or 0 when it's left out. */
  profileRows: number;
  /** Map rows inside its border. */
  mapRows: number;
}

/**
 * Split the history's width between the chart and table and the segment
 * panel, and the panel's rows (all of them below the summary) between the
 * profile and the map. The panel is a third of the width, 24 to 40 columns,
 * and is left out unless 50 columns stay beside it. Each part's titled border
 * takes two of the rows, and the rows returned are the ones inside; the
 * profile is left out before the map gets fewer than 6.
 */
export function panelLayout(width: number, height: number): PanelLayout {
  const columns = Math.min(PANEL_MAX_COLUMNS, Math.max(PANEL_MIN_COLUMNS, Math.floor(width / 3)));
  const rows = height - PANEL_TOP_ROWS;
  const none = { columns: 0, left: width, profileRows: 0, mapRows: 0 };
  if (width - columns - PANEL_GAP < MIN_LEFT_COLUMNS || rows - FRAME < MIN_MAP_ROWS) return none;
  const left = width - columns - PANEL_GAP;
  if (rows - 2 * FRAME < MIN_PROFILE_ROWS + MIN_MAP_ROWS) return { columns, left, profileRows: 0, mapRows: rows - FRAME };
  const profileRows = Math.min(MAX_PROFILE_ROWS, Math.max(MIN_PROFILE_ROWS, Math.round(rows / 4)));
  return { columns, left, profileRows, mapRows: rows - 2 * FRAME - profileRows };
}

/** The minimum height the profile's scale spans, in metres, so a flat segment is drawn flat. */
const PROFILE_MIN_SPAN_M = 10;

/** The panel: the segment's elevation profile above a map of it on the selected ride, or notes where data is missing. */
function SegmentPanel(props: { track: SegmentTrack | null; profile: SegmentProfile | null; layout: PanelLayout; units: Units }) {
  const { track, profile, layout, units } = props;
  const columns = layout.columns - FRAME;
  const plot = useMemo(() => {
    if (!profile || layout.profileRows === 0) return null;
    const { x, y } = profile;
    const fmt = (v: number) => `${v > 0 ? "+" : ""}${elevation(v, units)}`;
    const lo = Math.min(...y);
    const hi = Math.max(Math.max(...y), lo + PROFILE_MIN_SPAN_M);
    const gutter = Math.max(fmt(hi).length, fmt(lo).length) + 1;
    const p = plotChart(
      { x, y },
      {
        columns,
        rows: layout.profileRows,
        kind: "area",
        color: SERIES_COLORS.elevation,
        xRange: [0, x[x.length - 1]!],
        formatY: fmt,
        gutter,
        minYSpan: PROFILE_MIN_SPAN_M,
      },
    );
    return p.fits && !p.empty ? p : null;
  }, [profile, columns, layout.profileRows, units]);
  const map = useMemo(() => {
    if (track?.kind !== "ok" || !track.route) return null;
    const size = { columns, rows: layout.mapRows };
    const m = drawRoute(track.route, {
      ...size,
      viewport: framing(track.route, track.from, track.to, size),
      highlight: {
        from: track.from,
        to: track.to,
        color: ACCENT,
        dim: ROUTE_DIM,
      },
    });
    return m.fits ? m : null;
  }, [track, columns, layout.mapRows]);

  if (!track) return null;
  return (
    <Box flexDirection="column" width={layout.columns}>
      {layout.profileRows > 0 ? (
        <Frame title="Elevation" width={layout.columns} height={layout.profileRows + FRAME}>
          <Box height={layout.profileRows} flexDirection="column">
            {plot ? <BrailleView cells={plot.cells} gutter={plot.gutter} /> : <Muted>No elevation data for this segment.</Muted>}
          </Box>
        </Frame>
      ) : null}
      <Frame title="Map" width={layout.columns} height={layout.mapRows + FRAME}>
        <Box height={layout.mapRows} flexDirection="column">
          {track.kind !== "ok" ? (
            <Muted>Can't show the segment for this ride.</Muted>
          ) : map ? (
            <BrailleView cells={map.cells} />
          ) : (
            <Muted>No GPS route for this ride.</Muted>
          )}
        </Box>
      </Frame>
    </Box>
  );
}

export interface SegmentEfforts {
  efforts: SegmentEffortRow[];
  /** Rides with detail cached, of all cached rides. */
  progress: { fetched: number; total: number };
}

const NONE: SegmentEfforts = {
  efforts: [],
  progress: { fetched: 0, total: 0 },
};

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
    () =>
      segmentId === null
        ? NONE
        : {
            efforts: repo.segmentEfforts(segmentId),
            progress: repo.detailProgress(),
          },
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

/** Bars that fit in `plotColumns` at their narrowest: one column each, with a blank column between. */
export const chartCapacity = (plotColumns: number): number => Math.max(1, Math.ceil(plotColumns / 2));

/** A y label right-aligned in the gutter, with a space before the plot. */
const gutterLabel = (s: string): string => s.slice(0, GUTTER - 1).padStart(GUTTER - 1) + " ";

export function SegmentHistory(props: {
  history: History;
  progress: { fetched: number; total: number };
  selectedIndex: number;
  offset: number;
  /** Bars hidden to the right of the chart window. */
  chartOffset: number;
  /** The selected effort's route slice, for the panel's map. */
  track: SegmentTrack | null;
  /** The segment's elevation profile, for the panel. */
  profile: SegmentProfile | null;
  units: Units;
  now: Date;
  width: number;
  height: number;
}) {
  const { history: h, units } = props;
  const layout = historyLayout(props.height - FRAME, h.timed);
  const selected = h.rows[props.selectedIndex];
  // The panel starts below the blank line above the frames, level with the `Efforts` frame.
  const panel = panelLayout(props.width, props.height - (layout.topGap ? 1 : 0));
  const inner = panel.left - FRAME;
  const plotColumns = inner - GUTTER;

  const barRows = layout.chartRows - 1;
  const win = h.chart && layout.chartRows > 0 ? chartWindow(h.chart, selected?.id, props.chartOffset, chartCapacity(plotColumns)) : null;
  const bw = win ? barWidth(win.bars.length, plotColumns) : 1;
  const bars =
    h.chart && win
      ? barCells(
          win.bars.map((b) => barHeight(b.elapsedS, h.chart!, barRows)),
          barRows,
          win.bars.map((b) => (b.id === h.chart!.fastestId ? ACCENT : undefined)),
          bw,
        )
      : null;

  if (!h.header) return <Text>No cached efforts on this segment.</Text>;

  const missing = props.progress.total - props.progress.fetched;
  const n = h.rows.length;
  const header = h.header;

  const anyIndoor = h.rows.some(isIndoor);
  const columns = anyIndoor ? COLUMNS : COLUMNS.filter((c) => c.id !== "power");
  const fitted = fitColumns(columns, DROP, inner);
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
  } else if (h.chart && win && bars) {
    const c = h.chart;
    const star = win.bars.findIndex((b) => b.id === c.fastestId);
    const gutter = Array.from({ length: barRows }, (_, r) =>
      gutterLabel(r === 0 ? duration(c.fastestS) : r === barRows - 1 ? `${duration(c.slowS)}${c.capped ? "+" : ""}` : ""),
    );
    const now = props.now;
    const last = barStart(win.bars.length - 1, bw) + bw - 1;
    const first: Tick = {
      col: 0,
      label: rideDate(win.bars[0]!.startDateLocal, now),
    };
    const ticks: Tick[] = [first];
    if (win.bars.length > 1) {
      const label = rideDate(win.bars[win.bars.length - 1]!.startDateLocal, now);
      const col = Math.max(0, last - label.length + 1);
      if (col >= first.label.length + 1) ticks.push({ col, label });
    }
    const col = win.selected === null ? undefined : barMiddle(win.selected, bw);
    chart = (
      <Box flexDirection="column">
        <Text wrap="truncate">
          {" ".repeat(GUTTER + (star >= 0 ? barMiddle(star, bw) : 0))}
          {star >= 0 ? <Text color={ACCENT}>★</Text> : null}
        </Text>
        <BrailleView cells={bars} gutter={gutter} />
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
      <Box marginTop={layout.topGap ? 1 : 0}>
        <Frame title="Efforts" width={panel.left}>
          <Box flexDirection="column" width={inner}>
            {chart}
            <Box marginTop={layout.chartGap ? 1 : 0}>
              <DataTable fitted={fitted} rows={rows} selectedIndex={props.selectedIndex} offset={props.offset} height={layout.tableRows} />
            </Box>
          </Box>
        </Frame>
        {panel.columns > 0 ? (
          <Box marginLeft={PANEL_GAP}>
            <SegmentPanel track={props.track} profile={props.profile} layout={panel} units={units} />
          </Box>
        ) : null}
      </Box>
    </Box>
  );
}
