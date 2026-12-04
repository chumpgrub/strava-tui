import { Box, Text } from "ink";
import { useMemo } from "react";
import { powerMetrics } from "../../analysis/power.js";
import { hrZones, timeInZones } from "../../analysis/zones.js";
import type { AthleteZones } from "../../api/types.js";
import { BrailleView } from "../../components/BrailleView.js";
import { FRAME, Frame } from "../../components/Frame.js";
import { type Stat, StatGrid } from "../../components/StatGrid.js";
import { Tiles } from "../../components/Tiles.js";
import { ZONE_STRIP_GAP, ZoneStrip } from "../../components/ZoneStrip.js";
import type { Units } from "../../config.js";
import type { CachedEffort } from "../../db/repo.js";
import type { Tile } from "../../feed/lens.js";
import { distance, duration, elevation, elevationInUnit, grouped, speed } from "../../format.js";
import type { RideDetailState } from "../../hooks/useRideDetail.js";
import { isIndoor } from "../../ride.js";
import { plotChart } from "../../render/chart.js";
import { type Route, drawRoute } from "../../render/map.js";
import { ACCENT } from "../../render/palette.js";
import { wrapLines } from "../../render/wrap.js";
import type { ChartData } from "./chartData.js";
import { INSET, overviewLayout } from "./overviewLayout.js";
import { badge, prCount, prLabel } from "./Segments.js";

const HIGHLIGHT_BADGE = 9;
const HIGHLIGHT_TIME = 8;

type Value = { value: string; muted?: boolean };

/** A formatted value, or a muted `—` when it's unavailable (`…` while it's loading). */
const fmt = (v: number | null | undefined, f: (n: number) => string, waiting = false): Value =>
  v === null || v === undefined || Number.isNaN(v) ? { value: waiting ? "…" : "—", muted: true } : { value: f(v) };

const tile = (label: string, v: Value): Tile => ({ label, ...v });
const stat = (label: string, v: Value): Stat => ({ label, ...v });

/** The fitted, uncoloured route with start and finish markers; empty when it doesn't fit. */
function SmallMap(props: { route: Route; columns: number; rows: number }) {
  const { route, columns, rows } = props;
  const drawing = useMemo(() => drawRoute(route, { columns, rows, viewport: null }), [route, columns, rows]);
  if (!drawing.fits) return null;
  return <BrailleView cells={drawing.cells} />;
}

/** Altitude against distance, or null when it can't be plotted. */
function ElevationProfile(props: { chart: ChartData; width: number; rows: number }) {
  const { chart, width, rows } = props;
  const plot = useMemo(() => {
    const series = chart.series.find((s) => s.key === "elevation");
    const ax = chart.axes.distance;
    if (!series || !ax) return null;
    const p = plotChart(
      { x: ax.x, y: series.values },
      { columns: width, rows, kind: "area", color: series.color, xRange: ax.range, formatY: series.formatAxis },
    );
    return p.fits && !p.empty ? p : null;
  }, [chart, width, rows]);
  if (!plot) return null;
  return <BrailleView cells={plot.cells} gutter={plot.gutter} />;
}

/** `Highlights · 1 PR · 1 top 10`: PRs counted as on the Segments tab; top tens are KOM/QOM ranks 1–10. */
export function highlightsTitle(efforts: readonly Pick<CachedEffort, "prRank" | "komRank">[]): string {
  const tops = efforts.filter((e) => e.komRank !== null && e.komRank >= 1 && e.komRank <= 10).length;
  return `Highlights · ${prLabel(prCount(efforts))}${tops > 0 ? ` · ${tops} top 10` : ""}`;
}

function Highlights(props: { efforts: readonly CachedEffort[]; rows: number }) {
  const { efforts, rows } = props;
  const overflow = efforts.length > rows;
  const shown = overflow ? efforts.slice(0, rows - 1) : efforts;
  return (
    <>
      {shown.map((e) => (
        <Box key={e.id}>
          <Box width={HIGHLIGHT_BADGE} flexShrink={0}>
            <Text color={ACCENT} wrap="truncate-end">
              {badge(e)}
            </Text>
          </Box>
          <Box flexGrow={1} flexShrink={1}>
            <Text wrap="truncate-end">{e.name}</Text>
          </Box>
          <Box width={HIGHLIGHT_TIME} flexShrink={0} justifyContent="flex-end">
            {e.elapsedTimeS === null ? <Text dimColor>—</Text> : <Text>{duration(e.elapsedTimeS)}</Text>}
          </Box>
        </Box>
      ))}
      {overflow ? (
        <Text dimColor wrap="truncate-end">
          {efforts.length - shown.length} more on the Segments tab
        </Text>
      ) : null}
    </>
  );
}

/** `lines` cut to `rows`, the last ending in `…` when some are left out. */
export function clipLines(lines: readonly string[], rows: number, width: number): string[] {
  if (lines.length <= rows) return [...lines];
  const out = lines.slice(0, rows);
  const last = out[rows - 1] ?? "";
  out[rows - 1] = `${last.length >= width ? last.slice(0, width - 1) : last}…`;
  return out;
}

export function Overview(props: {
  rd: RideDetailState;
  units: Units;
  width: number;
  height: number;
  /** The terminal width, which decides whether the route fits beside the tiles and Details. */
  screenColumns: number;
  ftp: number | null;
  zones: AthleteZones | undefined;
  chart: ChartData | null;
  route: Route | null;
}) {
  const { data, loading } = props.rd;
  if (!data) return null;
  const { units, width } = props;
  const r = data.ride;
  const d = data.detail;
  const indoor = isIndoor(r);
  const fetchingDetail = d === null && loading;
  const fetchingStreams = data.streamsFetchedAt === null && loading;
  const w = (n: number) => `${Math.round(n)} W`;

  const tiles: Tile[] = [
    tile("distance", fmt(r.distanceM, (m) => distance(m, units, 2))),
    tile("moving time", fmt(r.movingTimeS, duration)),
    tile("elevation", fmt(r.elevationGainM, (m) => elevation(m, units))),
  ];
  const stopped = r.elapsedTimeS !== null && r.movingTimeS !== null ? Math.max(0, r.elapsedTimeS - r.movingTimeS) : null;
  const stats: Stat[] = [
    stat("Elapsed time", fmt(r.elapsedTimeS, duration)),
    stat("Stopped", fmt(stopped, duration)),
    stat("Max speed", fmt(r.maxSpeedMps, (v) => speed(v, units))),
    stat("Avg HR", fmt(r.avgHr, (v) => `${Math.round(v)} bpm`)),
    stat("Max HR", fmt(r.maxHr, (v) => `${Math.round(v)} bpm`)),
    stat("Calories", fmt(d?.calories || null, (n) => `${grouped(n)} kcal`, fetchingDetail)),
  ];
  const avgSpeed = fmt(r.avgSpeedMps, (v) => speed(v, units));
  const effort = fmt(r.sufferScore, grouped);
  let ftpNote = false;
  if (indoor) {
    const p = powerMetrics({
      time: props.rd.stream("time"),
      watts: props.rd.stream("watts"),
      movingTimeS: r.movingTimeS,
      ftp: props.ftp,
      fallbackMax: d?.max_watts ?? null,
    });
    tiles.push(
      tile("NP", fmt(p.np, w, fetchingStreams)),
      tile("IF", fmt(p.intensityFactor, (n) => n.toFixed(2), fetchingStreams)),
      tile("TSS (est.)", fmt(p.tss, (n) => String(n), fetchingStreams)),
    );
    stats.push(
      stat("Avg speed", avgSpeed),
      stat("Rel. effort", effort),
      stat("Avg power", fmt(r.avgWatts, w)),
      stat("Max power", fmt(p.maxPower, w, fetchingStreams || fetchingDetail)),
    );
    ftpNote = props.ftp === null;
  } else {
    tiles.push(tile("avg speed", avgSpeed), tile("relative effort", effort));
  }

  // Time in HR zones, once the streams are here and zones are known.
  const time = props.rd.stream("time");
  const heartrate = props.rd.stream("heartrate");
  const hz = hrZones(props.zones);
  const zoneSeconds = time && heartrate && heartrate.length > 0 && hz ? timeInZones(time, heartrate, hz) : null;
  const zoneStrip = zoneSeconds !== null && zoneSeconds.some((s) => s > 0);

  const chart = props.chart;
  const profile = !!(chart?.axes.distance && chart.series.some((s) => s.key === "elevation"));
  const highlights = d ? data.efforts.filter((e) => badge(e) !== "") : [];
  const description = d?.description?.trim() ?? "";

  const layout = overviewLayout({
    width,
    height: props.height,
    screenColumns: props.screenColumns,
    stats: stats.length,
    zoneStrip,
    ftpNote,
    route: props.route !== null,
    profile,
    highlights: highlights.length,
    noteLines: (inner) => (description ? wrapLines(description, inner).length : 0),
  });
  const bare = !layout.framed;
  const f = bare ? 0 : FRAME;
  const pad = bare ? 0 : INSET;
  const inner = width - f;
  const content = inner - 2 * pad;
  const leftContent = layout.left - f - 2 * pad;

  // The elevation frame's title: the gain and the altitude range.
  let elevationTitle = "Elevation";
  if (layout.elevationRows > 0) {
    let lo = Infinity;
    let hi = -Infinity;
    for (const v of props.rd.stream("altitude") ?? []) {
      if (typeof v !== "number" || !Number.isFinite(v)) continue;
      lo = Math.min(lo, v);
      hi = Math.max(hi, v);
    }
    if (r.elevationGainM !== null) elevationTitle += ` · ↑ ${elevation(r.elevationGainM, units)}`;
    if (lo <= hi) elevationTitle += ` · ${grouped(elevationInUnit(lo, units))}–${elevation(hi, units)}`;
  }

  const left = (
    <Box flexDirection="column" width={layout.left} flexShrink={0}>
      <Tiles tiles={tiles} title="Ride" width={layout.left} bare={bare} />
      <Frame title="Details" width={layout.left} bare={bare}>
        <Box flexDirection="column" paddingX={pad}>
          <StatGrid stats={stats} width={leftContent} />
          {ftpNote ? (
            <Text dimColor wrap="truncate-end">
              No FTP known: set it on Strava or with the `ftp` config key.
            </Text>
          ) : null}
          {zoneStrip ? (
            <Box marginTop={layout.stripGap ? ZONE_STRIP_GAP : 0}>
              <ZoneStrip seconds={zoneSeconds!} width={leftContent} />
            </Box>
          ) : null}
        </Box>
      </Frame>
    </Box>
  );

  return (
    <Box flexDirection="column">
      {layout.route ? (
        <Box>
          {left}
          <Box marginLeft={1}>
            <Frame title="Route" width={layout.route.columns} height={layout.route.rows} bare={bare}>
              <SmallMap route={props.route!} columns={layout.route.columns - f} rows={layout.route.rows - f} />
            </Frame>
          </Box>
        </Box>
      ) : (
        left
      )}
      {layout.elevationRows > 0 ? (
        <Frame title={elevationTitle} width={width} height={layout.elevationRows + f} bare={bare}>
          <ElevationProfile chart={chart!} width={inner} rows={layout.elevationRows} />
        </Frame>
      ) : null}
      {layout.highlightRows > 0 ? (
        <Frame title={highlightsTitle(highlights)} width={width} bare={bare}>
          <Box flexDirection="column" paddingX={pad}>
            <Highlights efforts={highlights} rows={layout.highlightRows} />
          </Box>
        </Frame>
      ) : null}
      {layout.notesRows > 0 ? (
        <Frame title="Notes" width={width} bare={bare}>
          <Box flexDirection="column" paddingX={pad}>
            {clipLines(wrapLines(description, content), layout.notesRows, content).map((line, i) => (
              <Text key={i} wrap="truncate">
                {line || " "}
              </Text>
            ))}
          </Box>
        </Frame>
      ) : null}
    </Box>
  );
}
