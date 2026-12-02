import { Box, Text } from "ink";
import type { Units } from "../config.js";
import { type LensMetric, metricPrecise, metricRounded, monthSpan } from "../feed/lens.js";
import { monthTicks, vsAverage, type WeeklyTotals } from "../feed/weekly.js";
import { distance, duration } from "../format.js";
import { barCells, barMiddle, barWidth } from "../render/bars.js";
import { axisRow } from "../render/chart.js";
import { ACCENT, ROUTE_DIM } from "../render/palette.js";
import { BrailleView } from "./BrailleView.js";
import { FRAME, Frame } from "./Frame.js";

/** Columns left of the plot, so the bars line up with the table's Date column. */
export const INDENT = 2;

/** The plot's width inside a chart `width` columns wide (borders included). */
export const plotWidth = (width: number): number => Math.max(1, width - FRAME - INDENT);

/** Bar heights in eighths of a row: the largest week fills `rows`, any ridden week shows at least one eighth. */
export function weekHeights(weeks: readonly number[], rows: number): number[] {
  const max = Math.max(0, ...weeks);
  return weeks.map((v) => (v <= 0 || max === 0 ? 0 : Math.max(1, Math.round((v / max) * rows * 8))));
}

/**
 * The tallest week's total (`74 mi`, `12 h`, `8,200 ft`), centred over its bar
 * and kept inside the plot's `columns`. The most recent week wins a tie. `null`
 * when no week has any.
 */
export function peakLabel(
  weeks: readonly number[],
  barWidth: number,
  columns: number,
  units: Units,
  metric: LensMetric = "distance",
): { col: number; text: string } | null {
  const max = Math.max(0, ...weeks);
  if (max <= 0) return null;
  const i = weeks.lastIndexOf(max);
  const text = metricRounded(max, metric, units);
  const col = Math.max(0, Math.min(barMiddle(i, barWidth) - Math.floor((text.length - 1) / 2), columns - text.length));
  return { col, text };
}

/** The narrow band's stats: `this week 84.2 km · 2 rides · 4:12:30 · ▼ 41% vs avg · avg 142.0 km/wk` */
export function statsLine(t: WeeklyTotals, units: Units): string {
  const parts = [`this week ${distance(t.thisWeek, units)}`, `${t.thisWeekRides} ${t.thisWeekRides === 1 ? "ride" : "rides"}`];
  if (t.thisWeekRides > 0) parts.push(duration(t.thisWeekTimeS));
  const pct = vsAverage(t);
  if (pct !== null) parts.push(`${pct > 0 ? "▲ " : pct < 0 ? "▼ " : "±"}${Math.abs(pct)}% vs avg`);
  parts.push(`avg ${distance(t.average, units)}/wk`);
  return parts.join(" · ");
}

/**
 * The panel chart's stats: `this week 12.4 mi · avg 52.2 mi/wk · Jul–Nov`. The
 * average is over the weeks in view, labelled with the months they span
 * (`fromDay` to `toDay`). `thisWeek` is null when the range leaves out the
 * current week, and the line then starts with the average.
 */
export function panelStatsLine(
  inView: readonly number[],
  thisWeek: number | null,
  span: { fromDay: number; toDay: number },
  metric: LensMetric,
  units: Units,
): string {
  const avg = inView.length === 0 ? 0 : inView.reduce((a, b) => a + b, 0) / inView.length;
  const parts = thisWeek === null ? [] : [`this week ${metricPrecise(thisWeek, metric, units)}`];
  parts.push(`avg ${metricPrecise(avg, metric, units)}/wk`, monthSpan(span.fromDay, span.toDay));
  return parts.join(" · ");
}

/**
 * A framed bar chart of weekly totals, with the tallest week's total above its
 * bar, an axis row of month labels (when `axis` is set) and a stats line.
 * `highlight` draws one bar in the accent colour and dims the rest; without it
 * every bar is in the accent colour. `note` replaces the bars (an empty lens).
 * `width` is the outer width, borders included.
 */
export function WeeklyChart(props: {
  weeks: readonly number[];
  firstMonday: number;
  metric: LensMetric;
  units: Units;
  title: string;
  width: number;
  barRows: number;
  axis: boolean;
  stats: string;
  highlight?: number | null;
  note?: string;
}) {
  const { weeks, units, barRows } = props;
  const plot = plotWidth(props.width);
  const bw = barWidth(weeks.length, plot);
  const hl = props.highlight ?? null;
  const pad = " ".repeat(INDENT);
  const colors = weeks.map((_, i) => (hl === null || i === hl ? ACCENT : ROUTE_DIM));
  const cells = barCells(weekHeights(weeks, barRows), barRows, colors, bw);
  const peak = props.note === undefined ? peakLabel(weeks, bw, plot, units, props.metric) : null;
  return (
    <Frame title={props.title} width={props.width}>
      <Box flexDirection="column">
        <Text dimColor wrap="truncate">
          {pad}
          {peak ? " ".repeat(peak.col) + peak.text : ""}
        </Text>
        {props.note === undefined ? (
          <BrailleView cells={cells} gutter={cells.map(() => pad)} />
        ) : (
          <Box flexDirection="column" height={barRows}>
            <Text dimColor wrap="truncate-end">
              {pad}
              {props.note}
            </Text>
          </Box>
        )}
        {props.axis ? (
          <Text dimColor wrap="truncate">
            {pad}
            {props.note === undefined ? axisRow(monthTicks(props.firstMonday, weeks.length, bw), plot) : ""}
          </Text>
        ) : null}
        <Text dimColor wrap="truncate-end">
          {pad}
          {props.stats}
        </Text>
      </Box>
    </Frame>
  );
}
