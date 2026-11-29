import { Box, Text } from "ink";
import type { Zone } from "../analysis/zones.js";
import { duration } from "../format.js";

const LABEL = 4;
const RANGE = 10;
const TIME = 8;
const PCT = 5;

export function zoneRange(z: Zone): string {
  return z.max === null ? `${z.min}+` : `${z.min}–${z.max}`;
}

/** One row per zone: number, range, bar scaled to the largest zone, time and share. */
export function ZoneBars(props: { zones: readonly Zone[]; seconds: readonly number[]; width: number; color: string }) {
  const total = props.seconds.reduce((a, b) => a + b, 0);
  const max = Math.max(1, ...props.seconds);
  const barWidth = Math.max(4, props.width - LABEL - RANGE - TIME - PCT - 4);
  return (
    <Box flexDirection="column">
      {props.zones.map((z, i) => {
        const s = props.seconds[i] ?? 0;
        const filled = s > 0 ? Math.max(1, Math.round((s / max) * barWidth)) : 0;
        return (
          <Box key={i}>
            <Box width={LABEL}>
              <Text bold>Z{i + 1}</Text>
            </Box>
            <Box width={RANGE} marginLeft={1}>
              <Text dimColor>{zoneRange(z)}</Text>
            </Box>
            <Box width={barWidth} marginLeft={1}>
              <Text color={props.color}>{"█".repeat(filled)}</Text>
              <Text dimColor>{"·".repeat(barWidth - filled)}</Text>
            </Box>
            <Box width={TIME} justifyContent="flex-end">
              <Text>{duration(s)}</Text>
            </Box>
            <Box width={PCT} marginLeft={1} justifyContent="flex-end">
              <Text dimColor>{total > 0 ? `${Math.round((s / total) * 100)}%` : "0%"}</Text>
            </Box>
          </Box>
        );
      })}
    </Box>
  );
}
