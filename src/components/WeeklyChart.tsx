import { Box, Text } from "ink";
import type { Units } from "../config.js";
import { monthTicks, vsAverage, WEEKS, type WeeklyTotals } from "../feed/weekly.js";
import { distance, distanceInUnit, distanceUnit, duration } from "../format.js";
import { barCells, barMiddle, barWidth } from "../render/bars.js";
import { axisRow } from "../render/chart.js";
import { ACCENT } from "../render/palette.js";
import { BrailleView } from "./BrailleView.js";
import { FRAME, Frame } from "./Frame.js";

/** Columns left of the plot, so the bars line up with the table's Date column. */
const INDENT = 2;

/** Bar heights in eighths of a row: the largest week fills `rows`, any ridden week shows at least one eighth. */
export function weekHeights(weeks: readonly number[], rows: number): number[] {
  const max = Math.max(0, ...weeks);
  return weeks.map((v) => (v <= 0 || max === 0 ? 0 : Math.max(1, Math.round((v / max) * rows * 8))));
}

/**
 * The tallest week's total (`74 mi`), centred over its bar and kept inside
 * the plot's `columns`. The most recent week wins a tie. `null` when no week
 * has any distance.
 */
export function peakLabel(weeks: readonly number[], barWidth: number, columns: number, units: Units): { col: number; text: string } | null {
  const max = Math.max(0, ...weeks);
  if (max <= 0) return null;
  const i = weeks.lastIndexOf(max);
  const text = `${Math.round(distanceInUnit(max, units))} ${distanceUnit(units)}`;
  const col = Math.max(0, Math.min(barMiddle(i, barWidth) - Math.floor((text.length - 1) / 2), columns - text.length));
  return { col, text };
}

/** `this week 84.2 km · 2 rides · 4:12:30 · ▼ 41% vs avg · avg 142.0 km/wk` */
export function statsLine(t: WeeklyTotals, units: Units): string {
  const parts = [`this week ${distance(t.thisWeek, units)}`, `${t.thisWeekRides} ${t.thisWeekRides === 1 ? "ride" : "rides"}`];
  if (t.thisWeekRides > 0) parts.push(duration(t.thisWeekTimeS));
  const pct = vsAverage(t);
  if (pct !== null) parts.push(`${pct > 0 ? "▲ " : pct < 0 ? "▼ " : "±"}${Math.abs(pct)}% vs avg`);
  parts.push(`avg ${distance(t.average, units)}/wk`);
  return parts.join(" · ");
}

/**
 * The feed's weekly band: a framed bar chart of the last 12 weeks' distance,
 * with the tallest week's total above its bar, an axis row of month labels
 * (when `axis` is set) and the stats line. `width` is the outer width, borders included.
 */
export function WeeklyChart(props: { totals: WeeklyTotals; units: Units; width: number; barRows: number; axis: boolean }) {
  const { totals: t, units, barRows } = props;
  const plot = Math.max(1, props.width - FRAME - INDENT);
  const bw = barWidth(WEEKS, plot);
  const cells = barCells(weekHeights(t.weeks, barRows), barRows, t.weeks.map(() => ACCENT), bw);
  const peak = peakLabel(t.weeks, bw, plot, units);
  const pad = " ".repeat(INDENT);
  return (
    <Frame title="Weekly distance · 12 weeks" width={props.width}>
      <Box flexDirection="column">
        <Text dimColor wrap="truncate">
          {pad}
          {peak ? " ".repeat(peak.col) + peak.text : ""}
        </Text>
        <BrailleView cells={cells} gutter={cells.map(() => pad)} />
        {props.axis ? (
          <Text dimColor wrap="truncate">
            {pad}
            {axisRow(monthTicks(t.firstMonday, WEEKS, bw), plot)}
          </Text>
        ) : null}
        <Text dimColor wrap="truncate-end">
          {pad}
          {statsLine(t, units)}
        </Text>
      </Box>
    </Frame>
  );
}
