import { Box, Text } from "ink";
import { useMemo } from "react";
import { BrailleView } from "../../components/BrailleView.js";
import { FRAME, Frame } from "../../components/Frame.js";
import type { Units } from "../../config.js";
import type { RideDetailState } from "../../hooks/useRideDetail.js";
import { GUTTER, axisRow, plotChart, xTicks } from "../../render/chart.js";
import { type Axis, type ChartData, axisFor, columnOf } from "./chartData.js";
import { Muted, Readout, pending } from "./common.js";

/** Plot rows a chart needs at least. */
const MIN_PLOT_ROWS = 3;
/** Rows an unframed chart needs at least: its label plus 3 plot rows. */
const MIN_CHART_ROWS = MIN_PLOT_ROWS + 1;

export interface ChartLayout {
  /** Plot rows for each shown chart, in display order. */
  rows: number[];
  hidden: number;
  /** Each chart in its own titled frame (all shown), or each with a label line above it. */
  framed: boolean;
}

/**
 * Share `height` among `count` charts after the readout and x-axis rows (and
 * any note rows). Framed, each chart costs its plot rows plus the frame, and
 * every chart must get at least 3 plot rows. Unframed (the fallback), each
 * gets a label and at least 3 plot rows, and charts that don't fit are dropped
 * from the bottom. Either way the remainder goes to the first chart.
 */
export function chartLayout(count: number, height: number, noteRows: number): ChartLayout {
  const budget = height - 2 - noteRows;
  if (count > 0 && Math.floor(budget / (MIN_PLOT_ROWS + FRAME)) >= count) {
    return { rows: share(budget, count, FRAME), hidden: 0, framed: true };
  }
  let n = Math.min(count, Math.floor(budget / MIN_CHART_ROWS));
  let left = budget;
  if (n < count) {
    left -= 1; // the "N charts hidden" note
    n = Math.max(0, Math.min(count, Math.floor(left / MIN_CHART_ROWS)));
  }
  if (n === 0) return { rows: [], hidden: count, framed: false };
  return { rows: share(left, n, 1), hidden: count - n, framed: false };
}

/** `budget` rows split evenly among `n` charts, less `overhead` each, the remainder to the first. */
function share(budget: number, n: number, overhead: number): number[] {
  const each = Math.floor(budget / n);
  const rows = Array.from({ length: n }, () => each - overhead);
  rows[0]! += budget - n * each;
  return rows;
}

/** The x-axis row; on a tick label, the cursor shows as that character in inverse instead of `▲`. */
export function AxisRow(props: { unit: string; row: string; col: number; /** Columns before the gutter: 1 to line up under framed plots. */ pad?: number }) {
  const { row, col } = props;
  const at = row[col] ?? " ";
  return (
    <Text wrap="truncate">
      <Text dimColor>{" ".repeat(props.pad ?? 0)}{props.unit.padStart(GUTTER - 1)} </Text>
      <Text dimColor>{row.slice(0, col)}</Text>
      <Text inverse={at !== "▲"}>{at}</Text>
      <Text dimColor>{row.slice(col + 1)}</Text>
    </Text>
  );
}

export function Charts(props: {
  rd: RideDetailState;
  chart: ChartData | null;
  axis: Axis;
  cursor: number;
  units: Units;
  width: number;
  height: number;
  /** Set after `x` on a ride without distance. */
  axisNote: boolean;
}) {
  const { data, loading, status } = props.rd;
  const { chart, width } = props;
  const ax = chart ? axisFor(chart, props.axis) : null;
  const noteRows = props.axisNote ? 1 : 0;
  const layout = chartLayout(chart?.series.length ?? 0, props.height, noteRows);
  // Two columns narrower than the screen whether framed or not, so the cursor step is the same.
  const columns = width - FRAME;
  const plotColumns = columns - GUTTER;

  // Plotted once per data, axis and size; the cursor is overlaid at render time.
  const plots = useMemo(
    () =>
      chart && ax
        ? layout.rows.map((rows, i) => {
            const s = chart.series[i]!;
            return plotChart(
              { x: ax.x, y: s.values, breakAfter: ax.breakAfter },
              { columns, rows, kind: s.kind, color: s.color, xRange: ax.range, formatY: s.formatAxis },
            );
          })
        : [],
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `layout` is derived from these
    [chart, ax, columns, layout.rows.join(",")],
  );

  if (!data) return null;
  const wait = pending(data.streamsFetchedAt !== null, loading, status.error);
  if (wait) return wait;
  if (!chart || !ax) return <Muted>This ride has no stream data to chart.</Muted>;
  if (layout.rows.length === 0 || plots.some((p) => !p.fits)) {
    return <Muted>The terminal is too small to show charts.</Muted>;
  }

  const col = columnOf(ax, props.cursor, plotColumns);
  const ticks = xTicks(ax.range, plotColumns, ax.formatTick, ax.steps);

  return (
    <Box flexDirection="column">
      <Readout chart={chart} cursor={props.cursor} units={props.units} />
      {props.axisNote && <Muted>Distance isn't available for this ride, so charts are against time.</Muted>}
      {plots.map((p, i) => {
        const s = chart.series[i]!;
        if (!p.fits || p.empty) return null;
        const view = <BrailleView cells={p.cells} gutter={p.gutter} overlay={col} />;
        return layout.framed ? (
          <Frame key={s.key} title={s.label} width={width} height={layout.rows[i]! + FRAME}>
            {view}
          </Frame>
        ) : (
          <Box key={s.key} flexDirection="column">
            <Text color={s.color} wrap="truncate-end">
              {" ".repeat(GUTTER)}
              {s.label}
            </Text>
            {view}
          </Box>
        );
      })}
      <AxisRow unit={ax.unit} row={axisRow(ticks, plotColumns, col)} col={col} pad={layout.framed ? 1 : 0} />
      {layout.hidden > 0 && (
        <Muted>
          {layout.hidden} {layout.hidden === 1 ? "chart is" : "charts are"} hidden; a taller terminal shows{" "}
          {layout.hidden === 1 ? "it" : "them"}.
        </Muted>
      )}
    </Box>
  );
}
