import { Box, Text } from "ink";
import { useMemo } from "react";
import { powerMetrics } from "../../analysis/power.js";
import { BrailleView } from "../../components/BrailleView.js";
import { type Stat, StatGrid, statGridRows } from "../../components/StatGrid.js";
import type { Units } from "../../config.js";
import { distance, duration, elevation, grouped, speed } from "../../format.js";
import type { RideDetailState } from "../../hooks/useRideDetail.js";
import { isIndoor } from "../../ride.js";
import { plotChart } from "../../render/chart.js";
import { type Route, drawRoute } from "../../render/map.js";
import type { ChartData } from "./chartData.js";

const PROFILE_ROWS = 5;
const PROFILE_MIN_ROWS = 3;
/** The route map beside the grid needs this many screen columns, and at least this many rows. */
const MAP_MIN_SCREEN = 100;
const MAP_MIN_ROWS = 4;
const MAP_MAX_COLUMNS = 40;

/** The small fitted, uncoloured route map with start and finish markers; null when it doesn't fit. */
function SmallMap(props: { route: Route; columns: number; rows: number }) {
  const { route, columns, rows } = props;
  const drawing = useMemo(() => drawRoute(route, { columns, rows, viewport: null }), [route, columns, rows]);
  if (!drawing.fits) return null;
  return <BrailleView cells={drawing.cells} />;
}

/** Altitude against distance, or null when there's no altitude or distance stream. */
function ElevationProfile(props: { chart: ChartData | null; width: number; rows: number }) {
  const { chart, width, rows } = props;
  const plot = useMemo(() => {
    const elevation = chart?.series.find((s) => s.key === "elevation");
    const ax = chart?.axes.distance;
    if (!elevation || !ax || rows < PROFILE_MIN_ROWS) return null;
    const p = plotChart(
      { x: ax.x, y: elevation.values },
      { columns: width, rows, kind: "area", color: elevation.color, xRange: ax.range, formatY: elevation.formatAxis },
    );
    return p.fits && !p.empty ? p : null;
  }, [chart, width, rows]);
  if (!plot) return null;
  return (
    <Box marginTop={1}>
      <BrailleView cells={plot.cells} gutter={plot.gutter} />
    </Box>
  );
}

export function Overview(props: {
  rd: RideDetailState;
  units: Units;
  width: number;
  height: number;
  /** The terminal width, which decides whether the route map fits beside the grid. */
  screenColumns: number;
  ftp: number | null;
  chart: ChartData | null;
  route: Route | null;
}) {
  const { data, loading } = props.rd;
  if (!data) return null;
  const r = data.ride;
  const d = data.detail;
  const indoor = isIndoor(r);
  const fetchingDetail = d === null && loading;
  const fetchingStreams = data.streamsFetchedAt === null && loading;

  const stat = (label: string, v: number | null | undefined, f: (n: number) => string, waiting = false): Stat =>
    v === null || v === undefined ? { label, value: waiting ? "…" : "—", muted: true } : { label, value: f(v) };

  const stats: Stat[] = [
    stat("Distance", r.distanceM, (m) => distance(m, props.units, 2)),
    stat("Moving time", r.movingTimeS, duration),
    stat("Elapsed time", r.elapsedTimeS, duration),
    stat("Elevation", r.elevationGainM, (m) => elevation(m, props.units)),
    stat("Avg speed", r.avgSpeedMps, (v) => speed(v, props.units)),
    stat("Max speed", r.maxSpeedMps, (v) => speed(v, props.units)),
    stat("Avg HR", r.avgHr, (v) => `${Math.round(v)} bpm`),
    stat("Max HR", r.maxHr, (v) => `${Math.round(v)} bpm`),
    stat("Calories", d?.calories || null, (n) => `${grouped(n)} kcal`, fetchingDetail),
    stat("Rel. effort", r.sufferScore, grouped),
  ];

  let ftpNote = false;
  if (indoor) {
    const time = props.rd.stream("time");
    const watts = props.rd.stream("watts");
    const p = powerMetrics({
      time,
      watts,
      movingTimeS: r.movingTimeS,
      ftp: props.ftp,
      fallbackMax: d?.max_watts ?? null,
    });
    const w = (n: number) => `${Math.round(n)} W`;
    stats.push(
      stat("Avg power", r.avgWatts, w),
      stat("NP", p.np, w, fetchingStreams),
      stat("Max power", p.maxPower, w, fetchingStreams || fetchingDetail),
      stat("IF", p.intensityFactor, (n) => n.toFixed(2), fetchingStreams),
      stat("TSS (est.)", p.tss, (n) => String(n), fetchingStreams),
    );
    ftpNote = props.ftp === null;
  }

  const description = d?.description?.trim();
  // On a wide screen, the route map sits to the right of the grid, as tall as the grid at its reduced width.
  const mapCols = Math.min(MAP_MAX_COLUMNS, Math.floor(props.screenColumns / 3));
  const gridWithMap = props.width - mapCols - 1;
  const mapRows = statGridRows(stats.length, gridWithMap);
  const showMap = props.route !== null && props.screenColumns >= MAP_MIN_SCREEN && mapRows >= MAP_MIN_ROWS;
  const gridWidth = showMap ? gridWithMap : props.width;
  // The grid and FTP note come first; the profile takes up to 5 of the rows left (plus its top margin).
  const profileRows = Math.min(PROFILE_ROWS, props.height - statGridRows(stats.length, gridWidth) - (ftpNote ? 1 : 0) - 1);
  return (
    <Box flexDirection="column">
      {showMap ? (
        <Box>
          <Box width={gridWidth} marginRight={1} flexShrink={0}>
            <StatGrid stats={stats} width={gridWidth} />
          </Box>
          <SmallMap route={props.route!} columns={mapCols} rows={mapRows} />
        </Box>
      ) : (
        <StatGrid stats={stats} width={props.width} />
      )}
      {ftpNote && (
        <Text dimColor>No FTP known: set it on Strava, or with the `ftp` key in config.toml, for IF and TSS.</Text>
      )}
      <ElevationProfile chart={props.chart} width={props.width} rows={profileRows} />
      {description ? (
        <Box marginTop={1} width={props.width}>
          <Text wrap="wrap">{description}</Text>
        </Box>
      ) : null}
    </Box>
  );
}
