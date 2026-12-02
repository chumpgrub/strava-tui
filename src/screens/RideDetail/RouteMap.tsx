import { Text } from "ink";
import { useMemo } from "react";
import type { DetailedActivity, StreamType, StreamValues } from "../../api/types.js";
import { BrailleView } from "../../components/BrailleView.js";
import { FRAME, Frame } from "../../components/Frame.js";
import type { Units } from "../../config.js";
import { speed } from "../../format.js";
import type { RideDetailState } from "../../hooks/useRideDetail.js";
import {
  COLOUR_METRICS,
  type ColourMetric,
  type Colouring,
  MARKERS,
  type Route,
  type Size,
  type Viewport,
  drawRoute,
  metricColouring,
  routeFor,
} from "../../render/map.js";
import { ROUTE_GRADIENT } from "../../render/palette.js";
import type { ChartData } from "./chartData.js";
import { Muted, Readout, failureReason, pending } from "./common.js";

type StreamGetter = <K extends StreamType>(type: K) => StreamValues[K] | undefined;

/** A ride's route and the metrics it can be coloured by, built once per cached data. */
export interface MapData {
  route: Route | null;
  /** Available colour metrics, in cycling order. */
  metrics: ColourMetric[];
  colourings: Partial<Record<ColourMetric, Colouring>>;
}

const METRIC_STREAM: Record<ColourMetric, StreamType> = {
  speed: "velocity_smooth",
  heartrate: "heartrate",
  power: "watts",
  grade: "grade_smooth",
};

export const METRIC_LABELS: Record<ColourMetric, string> = {
  speed: "Speed",
  heartrate: "Heart rate",
  power: "Power",
  grade: "Grade",
};

export function buildMapData(
  stream: StreamGetter,
  src: { detail: DetailedActivity | null | undefined; summaryPolyline: string | null; indoor: boolean },
): MapData {
  const route = routeFor({
    latlng: stream("latlng"),
    detailPolyline: src.detail?.map?.polyline,
    summaryPolyline: src.summaryPolyline,
  });
  const metrics: ColourMetric[] = [];
  const colourings: MapData["colourings"] = {};
  // Colour needs points matched to samples; power is offered only indoors.
  if (route?.matched) {
    for (const m of COLOUR_METRICS) {
      if (m === "power" && !src.indoor) continue;
      const c = metricColouring(stream(METRIC_STREAM[m]), m);
      if (c) {
        metrics.push(m);
        colourings[m] = c;
      }
    }
  }
  return { route, metrics, colourings };
}

/** The next colour metric after `current` (null is none), wrapping back to none. */
export function nextMetric(current: ColourMetric | null, available: readonly ColourMetric[]): ColourMetric | null {
  if (available.length === 0) return null;
  if (current === null) return available[0]!;
  const i = available.indexOf(current);
  return i < 0 || i === available.length - 1 ? null : available[i + 1]!;
}

/** The map area: inside the frame, less the readout line above and the legend line below. */
export const mapSize = (width: number, height: number): Size => ({ columns: width - FRAME, rows: height - FRAME - 2 });

/** `Map · 4×`, with the colour metric's name when the route is coloured: `Map · 4× · Heart rate`. */
export const mapTitle = (zoom: number, metric: ColourMetric | null): string => `Map · ${zoom}×${metric ? ` · ${METRIC_LABELS[metric]}` : ""}`;

function formatValue(metric: ColourMetric, v: number, units: Units): string {
  switch (metric) {
    case "speed":
      return speed(v, units);
    case "heartrate":
      return `${Math.round(v)} bpm`;
    case "power":
      return `${Math.round(v)} W`;
    case "grade": {
      const n = Math.round(v);
      return `${n > 0 ? "+" : n < 0 ? "−" : ""}${Math.abs(n)}%`;
    }
  }
}

const Sep = () => <Text dimColor> · </Text>;

const C = () => <Text color="cyan">c</Text>;

/** Why the route is uncoloured when it isn't matched to samples. */
function streamsNote(rd: RideDetailState): React.ReactNode {
  const fetched = rd.data?.streamsFetchedAt != null;
  if (!fetched && rd.loading) return <Text dimColor>Loading the ride's streams…</Text>;
  if (!fetched && rd.status.error !== undefined) {
    return (
      <Text>
        Couldn't load the streams because {failureReason(rd.status.error)}.{" "}
        <Text dimColor>
          Press <Text color="cyan">r</Text> to retry.
        </Text>
      </Text>
    );
  }
  return <Text dimColor>colour needs the ride's streams</Text>;
}

function Legend(props: {
  rd: RideDetailState;
  route: Route;
  colouring: Colouring | null;
  metrics: readonly ColourMetric[];
  loop: boolean;
  units: Units;
}) {
  const { colouring, units } = props;
  let colour: React.ReactNode;
  if (!props.route.matched) colour = streamsNote(props.rd);
  else if (colouring) {
    colour = (
      <Text>
        {METRIC_LABELS[colouring.metric]} {formatValue(colouring.metric, colouring.low, units)}{" "}
        {ROUTE_GRADIENT.map((c) => (
          <Text key={c} color={c}>
            █
          </Text>
        ))}{" "}
        {formatValue(colouring.metric, colouring.high, units)}
        <Sep />
        <Text dimColor>
          <C /> to change
        </Text>
      </Text>
    );
  } else if (props.metrics.length === 0) colour = <Text dimColor>colour: none (no data to colour by)</Text>;
  else {
    colour = (
      <Text dimColor>
        colour: none · <C /> to change
      </Text>
    );
  }
  return (
    <Text wrap="truncate-end">
      {props.loop ? (
        <Text dimColor>{MARKERS.loop} start and finish</Text>
      ) : (
        <Text dimColor>
          {MARKERS.start} start {MARKERS.finish} finish
        </Text>
      )}
      <Sep />
      {colour}
    </Text>
  );
}

export function RouteMap(props: {
  rd: RideDetailState;
  map: MapData;
  metric: ColourMetric | null;
  viewport: Viewport | null;
  cursor: number;
  chart: ChartData | null;
  units: Units;
  width: number;
  height: number;
  indoor: boolean;
}) {
  const { rd, map, width, height } = props;
  const { route } = map;
  const colouring = route?.matched && props.metric ? (map.colourings[props.metric] ?? null) : null;
  const size = mapSize(width, height);

  // Drawn once per route, size, view and colour; the cursor is overlaid at render time.
  const drawing = useMemo(
    () => (route ? drawRoute(route, { ...size, viewport: props.viewport, colour: colouring }) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `size` is derived from width and height
    [route, size.columns, size.rows, props.viewport, colouring],
  );

  const { data } = rd;
  if (!data) return null;
  if (!route || !drawing) {
    // No route yet: wait for the streams, then say why there's none.
    const wait = pending(data.streamsFetchedAt !== null, rd.loading, rd.status.error);
    if (wait) return wait;
    return <Muted>{props.indoor ? "Indoor ride — no route" : "This ride has no GPS route."}</Muted>;
  }
  if (!drawing.fits) return <Muted>The terminal is too small to show the map.</Muted>;

  const at = route.matched && props.chart ? drawing.project(props.cursor) : null;
  const loop = drawing.cells.some((row) => row.some((c) => c.ch === MARKERS.loop));

  return (
    <Frame title={mapTitle(props.viewport?.zoom ?? 1, colouring?.metric ?? null)} width={width}>
      {props.chart ? <Readout chart={props.chart} cursor={props.cursor} units={props.units} /> : <Text> </Text>}
      <BrailleView cells={drawing.cells} mark={at ? { ...at, ch: MARKERS.cursor } : null} />
      <Legend
        rd={rd}
        route={route}
        colouring={colouring}
        metrics={map.metrics}
        loop={loop}
        units={props.units}
      />
    </Frame>
  );
}
