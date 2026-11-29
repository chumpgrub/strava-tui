import { Box, Text } from "ink";
import type { Units } from "../config.js";
import { distance } from "../format.js";
import { sparkline, type WeeklyTotals } from "../feed/weekly.js";

export function WeeklySparkline(props: { totals: WeeklyTotals; units: Units }) {
  return (
    <Box>
      <Text dimColor>12 weeks </Text>
      <Text color="#fc4c02">{sparkline(props.totals.weeks)}</Text>
      <Text dimColor>
        {"  "}this week {distance(props.totals.thisWeek, props.units)} · avg {distance(props.totals.average, props.units)}/wk
      </Text>
    </Box>
  );
}
