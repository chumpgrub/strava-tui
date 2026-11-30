import { Box, Text, useInput } from "ink";
import { useMemo, useState } from "react";
import { effectiveFtp } from "../../analysis/ftp.js";
import type { KeyHelp } from "../../components/HelpOverlay.js";
import type { Config, Units } from "../../config.js";
import type { CachedGear, Repo } from "../../db/repo.js";
import { resolveOffset } from "../../feed/state.js";
import { rideDate } from "../../format.js";
import { useRideDetail } from "../../hooks/useRideDetail.js";
import { isIndoor } from "../../ride.js";
import type { DetailService } from "../../sync/detail.js";
import { GUTTER } from "../../render/chart.js";
import { type ColourMetric, type PanDirection, type Viewport, centreOn, clamp, contains, fitted, pan, pointAt, zoomIn, zoomOut } from "../../render/map.js";
import { Charts } from "./Charts.js";
import { type Axis, axisFor, buildChartData, cursorEnd, moveByColumns } from "./chartData.js";
import { LAPS_OVERHEAD, Laps, type LapsView, splitsFor } from "./Laps.js";
import { Overview } from "./Overview.js";
import { RouteMap, buildMapData, mapSize, nextMetric } from "./RouteMap.js";
import { SEGMENT_OVERHEAD, Segments } from "./Segments.js";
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
  ["r", "refetch this ride"],
  ["o", "open on strava.com"],
  ["Esc", "back to the feed"],
];

export const TABS = ["Overview", "Map", "Charts", "Segments", "Zones", "Laps"] as const;
export type Tab = (typeof TABS)[number];

export const stravaActivityUrl = (id: number) => `https://www.strava.com/activities/${id}`;

/** Rows used by the shell around the screen (header, padding, status bar) plus this screen's header and tab bar. */
const CHROME_ROWS = 5 + 4;

type TableKey = "segments" | "laps" | "splits";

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
  config: Pick<Config, "units" | "ftp">;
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

  const width = Math.max(20, props.size.columns - 2);
  const height = Math.max(4, props.size.rows - CHROME_ROWS);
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

  useInput(
    (input, key) => {
      const n = Number(input);
      if (Number.isInteger(n) && n >= 1 && n <= TABS.length) setTab(TABS[n - 1]!);
      else if (key.tab) {
        const i = TABS.indexOf(tab);
        setTab(TABS[(i + (key.shift ? TABS.length - 1 : 1)) % TABS.length]!);
      } else if (key.escape) props.onBack();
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
              ? moveByColumns(ax, cursor.index, -1, width - GUTTER)
              : input === "l" || key.rightArrow
                ? moveByColumns(ax, cursor.index, 1, width - GUTTER)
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
        const plotColumns = width - GUTTER;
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
      body = <Segments rd={rd} units={units} width={width - 2} height={height} {...selFor("segments")} />;
      break;
    case "Zones":
      body = <Zones rd={rd} width={width} zones={props.repo.getZones()?.zones} configFtp={props.config.ftp} stravaFtp={stravaFtp} />;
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
        {isIndoor(ride) ? "🏠" : "🚴"} {ride.name}
      </Text>
      <Text wrap="truncate-end">
        {rideDate(ride.startDateLocal, props.now)} {time} · {ride.sportType} · {bike}
        {device ? <Text dimColor> · {device}</Text> : null}
      </Text>
      <TabBar active={tab} />
      <Box marginTop={1} flexDirection="column">
        {body}
      </Box>
    </Box>
  );
}
