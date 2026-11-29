import { Box, Text } from "ink";
import { useMemo } from "react";
import { BrailleView } from "../../components/BrailleView.js";
import type { Units } from "../../config.js";
import type { RideDetailState } from "../../hooks/useRideDetail.js";
import { GUTTER, axisRow, plotChart, xTicks } from "../../render/chart.js";
import { ACCENT } from "../../render/palette.js";
import { type Axis, type ChartData, axisFor, columnOf, readoutAt } from "./chartData.js";
import { Muted, pending } from "./common.js";

/** Rows a chart needs at least: its label plus 3 plot rows. */
const MIN_CHART_ROWS = 4;

export interface ChartLayout {
  /** Plot rows for each shown chart, in display order. */
  rows: number[];
  hidden: number;
}

/**
 * Share `height` among `count` charts after the readout and x-axis rows (and
 * any note rows): each gets a label and at least 3 plot rows, the remainder
 * goes to the first, and charts that don't fit are dropped from the bottom.
 */
export function chartLayout(count: number, height: number, noteRows: number): ChartLayout {
  let budget = height - 2 - noteRows;
  let n = Math.min(count, Math.floor(budget / MIN_CHART_ROWS));
  if (n < count) {
    budget -= 1; // the "N charts hidden" note
    n = Math.max(0, Math.min(count, Math.floor(budget / MIN_CHART_ROWS)));
  }
  if (n === 0) return { rows: [], hidden: count };
  const each = Math.floor(budget / n);
  const rows = Array.from({ length: n }, () => each - 1);
  rows[0]! += budget - n * each;
  return { rows, hidden: count - n };
}

/** The x-axis row; on a tick label, the cursor shows as that character in inverse instead of `▲`. */
function AxisRow(props: { unit: string; row: string; col: number }) {
  const { row, col } = props;
  const at = row[col] ?? " ";
  return (
    <Text wrap="truncate">
      <Text dimColor>{props.unit.padStart(GUTTER - 1)} </Text>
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
  const plotColumns = width - GUTTER;

  // Plotted once per data, axis and size; the cursor is overlaid at render time.
  const plots = useMemo(
    () =>
      chart && ax
        ? layout.rows.map((rows, i) => {
            const s = chart.series[i]!;
            return plotChart(
              { x: ax.x, y: s.values, breakAfter: ax.breakAfter },
              { columns: width, rows, kind: s.kind, color: s.color, xRange: ax.range, formatY: s.formatAxis },
            );
          })
        : [],
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `layout` is derived from these
    [chart, ax, width, layout.rows.join(",")],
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
  const readout = readoutAt(chart, props.cursor, props.units);

  return (
    <Box flexDirection="column">
      <Text wrap="truncate-end">
        <Text color={ACCENT}>▸ </Text>
        {readout.map((e, i) => (
          <Text key={e.label}>
            {i > 0 ? <Text dimColor> · </Text> : null}
            {e.value === null ? <Text dimColor>—</Text> : <Text bold={i < 2}>{e.value}</Text>}
          </Text>
        ))}
      </Text>
      {props.axisNote && <Muted>Distance isn't available for this ride, so charts are against time.</Muted>}
      {plots.map((p, i) => {
        const s = chart.series[i]!;
        if (!p.fits || p.empty) return null;
        return (
          <Box key={s.key} flexDirection="column">
            <Text color={s.color} wrap="truncate-end">
              {" ".repeat(GUTTER)}
              {s.label}
            </Text>
            <BrailleView cells={p.cells} gutter={p.gutter} overlay={col} />
          </Box>
        );
      })}
      <AxisRow unit={ax.unit} row={axisRow(ticks, plotColumns, col)} col={col} />
      {layout.hidden > 0 && (
        <Muted>
          {layout.hidden} {layout.hidden === 1 ? "chart is" : "charts are"} hidden; a taller terminal shows{" "}
          {layout.hidden === 1 ? "it" : "them"}.
        </Muted>
      )}
    </Box>
  );
}
