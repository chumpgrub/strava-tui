import { Box, Text, useInput } from "ink";
import path from "node:path";
import { useMemo, useState } from "react";
import { effectiveFtp } from "../../analysis/ftp.js";
import type { KeyHelp } from "../../components/HelpOverlay.js";
import type { Config, Units } from "../../config.js";
import type { CachedGear, Repo } from "../../db/repo.js";
import { buildGpx, gpxFileName } from "../../export/gpx.js";
import { writeGpx } from "../../export/write.js";
import { resolveOffset } from "../../feed/state.js";
import { rideDate } from "../../format.js";
import { useRideDetail } from "../../hooks/useRideDetail.js";
import { categoryLabel, isIndoor, rideCategory } from "../../ride.js";
import type { DetailService } from "../../sync/detail.js";
import { GUTTER } from "../../render/chart.js";
import { type ColourMetric, type PanDirection, type Viewport, centreOn, clamp, contains, fitted, pan, pointAt, zoomIn, zoomOut } from "../../render/map.js";
import { Charts } from "./Charts.js";
import { failureReason } from "./common.js";
import { type Axis, axisFor, buildChartData, cursorEnd, moveByColumns } from "./chartData.js";
import { LAPS_OVERHEAD, Laps, type LapsView, splitsFor } from "./Laps.js";
import { Overview } from "./Overview.js";
import { RouteMap, buildMapData, mapSize, nextMetric } from "./RouteMap.js";
import { SEGMENT_OVERHEAD, Segments } from "./Segments.js";
import { FRAME, SegmentHistory, chartCapacity, historyLayout, panelLayout, useSegmentEfforts } from "./SegmentHistory.js";
import { buildSegmentHistory, chartWindow } from "./historyData.js";
import { useSegmentProfile, useSegmentTrack } from "./segmentTrack.js";
import { Zones } from "./Zones.js";

export const RIDE_KEYS: KeyHelp = [
  ["1–6", "switch tab"],
  ["Tab / S-Tab", "next / previous tab"],
  ["j / ↓, k / ↑", "move in the table"],
  ["g / G", "first / last row (cursor start / end)"],
  ["h / ←, l / →", "move the cursor (Charts, Map)"],
  ["H / L", "cursor 10 columns (Charts), pan west / east (Map)"],
  ["J / K", "pan south / north (Map)"],
  ["+ / =, -", "zoom in / out (Map)"],
  ["0", "reset the map view"],
  ["c", "cycle the route colour (Map)"],
  ["x", "charts against distance / time"],
  ["s", "laps / splits (Laps tab)"],
  ["Enter", "segment history (Segments)"],
  ["r", "refetch this ride"],
  ["o", "open on strava.com"],
  ["e", "export GPX"],
  ["Esc", "close the segment history, or back to the feed"],
];

export const TABS = ["Overview", "Map", "Charts", "Segments", "Zones", "Laps"] as const;
export type Tab = (typeof TABS)[number];

export const stravaActivityUrl = (id: number) => `https://www.strava.com/activities/${id}`;

/** Rows used by the shell around the screen (header, padding, status bar) plus this screen's header and tab bar. */
const CHROME_ROWS = 5 + 4;
/**
 * From this many terminal rows, a blank line sets the tab bar apart from the header. Below it the
 * row goes to the tab, so short terminals (80×24) keep the same layout as without the spacing.
 */
export const TAB_SPACING_MIN_ROWS = 30;

type TableKey = "segments" | "laps" | "splits";

type ExportMessage = { kind: "ok" | "error"; text: string };

/**
 * The open segment history: the segment, the effort it was opened from, the
 * selected effort, the table's offset and the chart's (bars hidden to the right).
 */
type HistoryState = { segmentId: number; fromEffortId: string; effortId: string; offset: number; chartOffset: number };

/** `path` with the home directory shortened to `~`. */
export function tildify(p: string, home: string): string {
  const rel = path.relative(home, p);
  if (rel === "") return "~";
  return rel.startsWith("..") || path.isAbsolute(rel) ? p : `~${path.sep}${rel}`;
}

function TabBar(props: { active: Tab }) {
  return (
    <Box>
      {TABS.map((t, i) => {
        const on = t === props.active;
        const label = `${i + 1} ${t}`;
        return (
          <Box key={t} marginRight={1}>
            {/* Brackets mark the active tab without relying on colour. */}
            <Text bold={on} color={on ? "#fc4c02" : undefined} dimColor={!on}>
              {on ? `[${label}]` : ` ${label} `}
            </Text>
          </Box>
        );
      })}
    </Box>
  );
}

export function RideDetail(props: {
  id: number;
  repo: Repo;
  detail: DetailService;
  gear: readonly CachedGear[];
  config: Pick<Config, "units" | "ftp" | "export">;
  /** Home directory, for showing export paths with `~`. */
  home: string;
  now: Date;
  size: { columns: number; rows: number };
  openBrowser: (url: string) => unknown;
  onBack: () => void;
  isActive: boolean;
}) {
  const units: Units = props.config.units;
  const rd = useRideDetail(props.id, { repo: props.repo, detail: props.detail });
  const [tab, setTab] = useState<Tab>("Overview");
  const [lapsView, setLapsView] = useState<LapsView>("laps");
  const [sel, setSel] = useState<Record<TableKey, { index: number; offset: number }>>({
    segments: { index: 0, offset: 0 },
    laps: { index: 0, offset: 0 },
    splits: { index: 0, offset: 0 },
  });

  const [exportMessage, setExportMessage] = useState<ExportMessage | null>(null);
  const [history, setHistory] = useState<HistoryState | null>(null);

  const width = Math.max(20, props.size.columns - 2);
  // The export message takes a row from the tab body while it's shown.
  const tabSpacing = props.size.rows >= TAB_SPACING_MIN_ROWS;
  const height = Math.max(4, props.size.rows - CHROME_ROWS - (tabSpacing ? 1 : 0) - (exportMessage ? 1 : 0));
  const { data, stream } = rd;
  const summary = data?.ride;
  const indoor = summary ? isIndoor(summary) : false;
  const chart = useMemo(
    () => (data && data.streamTypes.length > 0 ? buildChartData(stream, { indoor, units }) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `stream` is rebuilt with `data`
    [data, stream, indoor, units],
  );
  // The chart cursor is a stream sample index, so it survives axis toggles and resizes (and the map can follow it).
  const [cursor, setCursor] = useState<{ index: number; axis: Axis }>({ index: 0, axis: "distance" });
  const [axisNote, setAxisNote] = useState(false);
  const mapData = useMemo(
    () => buildMapData(stream, { detail: data?.detail, summaryPolyline: data?.ride.summaryPolyline ?? null, indoor }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `stream` is rebuilt with `data`
    [data, stream, indoor],
  );
  // Map state, kept across tabs: no colour and the fitted view (null) when a ride opens.
  const [colourMetric, setColourMetric] = useState<ColourMetric | null>(null);
  const [viewport, setViewport] = useState<Viewport | null>(null);
  const metric = colourMetric && mapData.metrics.includes(colourMetric) ? colourMetric : null;
  const splits = useMemo(
    () => (tab === "Laps" && lapsView === "splits" ? splitsFor({ ...rd, data, stream }, units) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `rd` is rebuilt every render; `data` and `stream` are what matter
    [data, stream, units, tab, lapsView],
  );

  const historyOpen = tab === "Segments" && history !== null;
  const segmentEfforts = useSegmentEfforts(props.repo, props.detail, historyOpen ? history.segmentId : null);
  const historyData = useMemo(
    () => (history ? buildSegmentHistory(segmentEfforts.efforts, history.fromEffortId) : null),
    [segmentEfforts, history?.fromEffortId],
  );
  /** The chart window's offset, resolved to keep `effortId`'s bar in view. */
  const historyChartOffset = (chartOffset: number, effortId: string | undefined): number =>
    historyData?.chart ? chartWindow(historyData.chart, effortId, chartOffset, chartCapacity(panelLayout(width - 2, height).left - FRAME - GUTTER)).offset : chartOffset;
  /** The history's selected row and scroll offsets, resolved from the selected effort's ID. */
  const historySel = (() => {
    if (!history || !historyData) return { index: 0, offset: 0, rows: 1, chartOffset: 0 };
    const len = historyData.rows.length;
    const rows = Math.max(1, historyLayout(height - FRAME, historyData.timed).tableRows);
    const index = Math.max(0, historyData.rows.findIndex((e) => e.id === history.effortId));
    return { index, offset: resolveOffset(history.offset, index, rows, len), rows, chartOffset: historyChartOffset(history.chartOffset, historyData.rows[index]?.id) };
  })();
  const segmentProfile = useSegmentProfile(props.repo, historyOpen ? segmentEfforts.efforts : null);
  const segmentTrack = useSegmentTrack(props.repo, props.detail, historyOpen && historyData ? historyData.rows[historySel.index] : undefined);
  const moveHistory = (i: number) => {
    if (!history || !historyData || historyData.rows.length === 0) return;
    const index = Math.min(Math.max(i, 0), historyData.rows.length - 1);
    const offset = resolveOffset(historySel.offset, index, historySel.rows, historyData.rows.length);
    const effortId = historyData.rows[index]!.id;
    setHistory({ ...history, effortId, offset, chartOffset: historyChartOffset(historySel.chartOffset, effortId) });
  };
  const changeTab = (t: Tab) => {
    if (t !== tab) setHistory(null);
    setTab(t);
  };

  const table: { key: TableKey; length: number; height: number } | null =
    tab === "Segments"
      ? { key: "segments", length: rd.data?.efforts.length ?? 0, height: height - SEGMENT_OVERHEAD }
      : tab === "Laps"
        ? lapsView === "laps"
          ? { key: "laps", length: rd.data?.laps.length ?? 0, height: height - LAPS_OVERHEAD }
          : { key: "splits", length: splits.length, height: height - LAPS_OVERHEAD }
        : null;

  const moveTo = (i: number) => {
    if (!table || table.length === 0) return;
    const index = Math.min(Math.max(i, 0), table.length - 1);
    setSel((s) => ({
      ...s,
      [table.key]: { index, offset: resolveOffset(s[table.key].offset, index, Math.max(1, table.height), table.length) },
    }));
  };

  /** Export from what's cached; never fetches. */
  const exportGpx = (): ExportMessage => {
    if (!data) return { kind: "error", text: "This ride is no longer cached." };
    if (data.streamsFetchedAt === null) {
      const err = rd.status.error;
      return err !== undefined && !rd.loading
        ? { kind: "error", text: `Nothing exported: the streams couldn't load because ${failureReason(err)}.` }
        : { kind: "error", text: "Nothing exported: the streams are still loading." };
    }
    const gpx = buildGpx({ ride: data.ride, stream });
    if ("error" in gpx) return { kind: "error", text: "This ride has no GPS track to export." };
    const dir = props.config.export.directory;
    try {
      const file = writeGpx(dir, gpxFileName(data.ride), gpx.xml);
      return { kind: "ok", text: `Saved GPX to ${tildify(file, props.home)}` };
    } catch (err) {
      return { kind: "error", text: `Couldn't export to ${tildify(dir, props.home)}: ${err instanceof Error ? err.message : String(err)}` };
    }
  };

  useInput(
    (input, key) => {
      if (input === "e") {
        setExportMessage(exportGpx());
        return;
      }
      // Any other key clears the export message.
      if (exportMessage) setExportMessage(null);
      if (historyOpen) {
        const cur = historySel.index;
        if (key.escape) return setHistory(null);
        if (input === "j" || key.downArrow) return moveHistory(cur + 1);
        if (input === "k" || key.upArrow) return moveHistory(cur - 1);
        if (input === "g") return moveHistory(0);
        if (input === "G") return moveHistory(Number.MAX_SAFE_INTEGER);
        // Anything else is handled as usual; switching tabs closes the history.
      }
      const n = Number(input);
      if (Number.isInteger(n) && n >= 1 && n <= TABS.length) changeTab(TABS[n - 1]!);
      else if (key.tab) {
        const i = TABS.indexOf(tab);
        changeTab(TABS[(i + (key.shift ? TABS.length - 1 : 1)) % TABS.length]!);
      } else if (key.escape) props.onBack();
      else if (key.return && tab === "Segments" && !historyOpen) {
        const efforts = rd.data?.detail ? rd.data.efforts : [];
        const e = efforts[Math.min(sel.segments.index, efforts.length - 1)];
        if (e) setHistory({ segmentId: e.segmentId, fromEffortId: e.id, effortId: e.id, offset: 0, chartOffset: 0 });
      }
      else if (input === "o") void Promise.resolve(props.openBrowser(stravaActivityUrl(props.id))).catch(() => undefined);
      // `r` also starts a sync, through the global handler.
      else if (input === "r") void props.detail.load(props.id, { priority: "interactive", force: true }).catch(() => undefined);
      else if (input === "s" && tab === "Laps") setLapsView((v) => (v === "laps" ? "splits" : "laps"));
      else if (tab === "Map") {
        const route = mapData.route;
        if (!route) return;
        const size = mapSize(width, height);
        const v = viewport ?? fitted(route);
        const view = (next: Viewport) => next !== v && setViewport(clamp(next, route, size));
        const PAN: Record<string, PanDirection> = { H: "west", J: "south", K: "north", L: "east" };
        if (input === "c") setColourMetric(nextMetric(metric, mapData.metrics));
        else if (input === "+" || input === "=") view(zoomIn(v));
        else if (input === "-") view(zoomOut(v));
        else if (input === "0") setViewport(null);
        else if (PAN[input]) view(pan(v, PAN[input], route, size));
        else {
          // The cursor needs points matched to samples.
          if (!chart || !route.matched) return;
          const ax = axisFor(chart, cursor.axis);
          const index =
            input === "h" || key.leftArrow
              ? moveByColumns(ax, cursor.index, -1, width - FRAME - GUTTER)
              : input === "l" || key.rightArrow
                ? moveByColumns(ax, cursor.index, 1, width - FRAME - GUTTER)
                : input === "g"
                  ? 0
                  : input === "G"
                    ? cursorEnd(chart)
                    : null;
          if (index === null) return;
          setCursor((c) => ({ ...c, index }));
          const pt = pointAt(route, index);
          if (pt && !contains(viewport, route, size, pt)) setViewport(centreOn(v, pt, route, size));
        }
      } else if (tab === "Charts") {
        if (!chart) return;
        const ax = axisFor(chart, cursor.axis);
        const plotColumns = width - FRAME - GUTTER;
        const move = (n: number) => setCursor((c) => ({ ...c, index: moveByColumns(ax, c.index, n, plotColumns) }));
        if (input === "h" || key.leftArrow) move(-1);
        else if (input === "l" || key.rightArrow) move(1);
        else if (input === "H") move(-10);
        else if (input === "L") move(10);
        else if (input === "g") setCursor((c) => ({ ...c, index: 0 }));
        else if (input === "G") setCursor((c) => ({ ...c, index: cursorEnd(chart) }));
        else if (input === "x") {
          if (chart.axes.distance) setCursor((c) => ({ ...c, axis: c.axis === "distance" ? "time" : "distance" }));
          else setAxisNote(true);
        }
      } else if (table) {
        const cur = sel[table.key].index;
        if (input === "j" || key.downArrow) moveTo(cur + 1);
        else if (input === "k" || key.upArrow) moveTo(cur - 1);
        else if (input === "g") moveTo(0);
        else if (input === "G") moveTo(table.length - 1);
      }
    },
    { isActive: props.isActive },
  );

  if (rd.status.deleted) {
    return (
      <Text>
        This ride was deleted on Strava and has been removed. Press <Text color="cyan">Esc</Text> to go back.
      </Text>
    );
  }
  if (!rd.data) return <Text>This ride is no longer cached. Press Esc to go back.</Text>;

  const ride = rd.data.ride;
  const athlete = props.repo.getAthlete();
  const stravaFtp = athlete?.ftp ?? null;
  const ftp = effectiveFtp(props.config.ftp, stravaFtp);
  const bike = ride.gearId ? (props.gear.find((g) => g.id === ride.gearId)?.name ?? "unknown bike") : "no bike";
  const device = rd.data.detail?.device_name;
  const time = ride.startDateLocal.slice(11, 16);

  const selFor = (k: TableKey) => {
    const len = k === "segments" ? rd.data!.efforts.length : k === "laps" ? rd.data!.laps.length : splits.length;
    const h = Math.max(1, height - (k === "segments" ? SEGMENT_OVERHEAD : LAPS_OVERHEAD));
    const index = Math.min(sel[k].index, Math.max(0, len - 1));
    return { selectedIndex: index, offset: resolveOffset(sel[k].offset, index, h, len) };
  };

  let body: React.ReactNode;
  switch (tab) {
    case "Overview":
      body = (
        <Overview
          rd={rd}
          units={units}
          width={width}
          height={height}
          screenColumns={props.size.columns}
          ftp={ftp}
          zones={props.repo.getZones()?.zones}
          chart={chart}
          route={mapData.route}
        />
      );
      break;
    case "Map":
      body = (
        <RouteMap
          rd={rd}
          map={mapData}
          metric={metric}
          viewport={viewport}
          cursor={chart ? Math.min(cursor.index, chart.length - 1) : 0}
          chart={chart}
          units={units}
          width={width}
          height={height}
          indoor={indoor}
        />
      );
      break;
    case "Charts":
      body = (
        <Charts
          rd={rd}
          chart={chart}
          axis={cursor.axis}
          cursor={chart ? Math.min(cursor.index, chart.length - 1) : 0}
          units={units}
          width={width}
          height={height}
          axisNote={axisNote}
        />
      );
      break;
    case "Segments":
      body =
        history && historyData ? (
          <SegmentHistory
            history={historyData}
            progress={segmentEfforts.progress}
            selectedIndex={historySel.index}
            offset={historySel.offset}
            chartOffset={historySel.chartOffset}
            track={segmentTrack}
            profile={segmentProfile}
            units={units}
            now={props.now}
            width={width - 2}
            height={height}
          />
        ) : (
          <Segments rd={rd} units={units} width={width - 2} height={height} {...selFor("segments")} />
        );
      break;
    case "Zones":
      body = <Zones rd={rd} width={width} height={height} screenColumns={props.size.columns} zones={props.repo.getZones()?.zones} configFtp={props.config.ftp} stravaFtp={stravaFtp} />;
      break;
    case "Laps":
      body = (
        <Laps
          rd={rd}
          units={units}
          width={width - 2}
          height={height}
          view={lapsView}
          splits={splits}
          {...selFor(lapsView === "laps" ? "laps" : "splits")}
        />
      );
      break;
  }

  return (
    <Box flexDirection="column">
      <Text bold wrap="truncate-end">
        {ride.name}
      </Text>
      <Text wrap="truncate-end">
        {rideDate(ride.startDateLocal, props.now)} {time} · {sportLabel(ride)} · {bike}
        {device ? <Text dimColor> · {device}</Text> : null}
      </Text>
      <Box marginTop={tabSpacing ? 1 : 0}>
        <TabBar active={tab} />
      </Box>
      {exportMessage ? (
        <Text wrap="truncate-end" color={exportMessage.kind === "ok" ? "green" : "yellow"}>
          {exportMessage.text}
        </Text>
      ) : null}
      <Box marginTop={1} flexDirection="column">
        {body}
      </Box>
    </Box>
  );
}

/** The ride's type label with its Strava sport type, e.g. "mtb (MountainBikeRide)", or the sport type alone. */
function sportLabel(r: { sportType: string; trainer: boolean }): string {
  const c = rideCategory(r);
  return c ? `${categoryLabel(c)} (${r.sportType})` : r.sportType;
}
