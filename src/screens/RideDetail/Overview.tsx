import { Box, Text } from "ink";
import { powerMetrics } from "../../analysis/power.js";
import { type Stat, StatGrid } from "../../components/StatGrid.js";
import type { Units } from "../../config.js";
import { distance, duration, elevation, grouped, speed } from "../../format.js";
import type { RideDetailState } from "../../hooks/useRideDetail.js";
import { isIndoor } from "../../ride.js";

export function Overview(props: { rd: RideDetailState; units: Units; width: number; ftp: number | null }) {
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
  return (
    <Box flexDirection="column">
      <StatGrid stats={stats} width={props.width} />
      {ftpNote && (
        <Text dimColor>No FTP known: set it on Strava, or with the `ftp` key in config.toml, for IF and TSS.</Text>
      )}
      {description ? (
        <Box marginTop={1} width={props.width}>
          <Text wrap="wrap">{description}</Text>
        </Box>
      ) : null}
    </Box>
  );
}
