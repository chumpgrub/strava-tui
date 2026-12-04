import { Box, Text } from "ink";
import { zoneColor } from "../render/palette.js";

/**
 * Each zone's share of `width` cells, proportional to its seconds: floored,
 * then the leftover cells go to the largest remainders, so the widths sum to
 * `width`. A zone with any time gets at least one cell (taken from the widest
 * zone) while there are cells to give. All zeros when there's no time.
 */
export function zoneStripWidths(seconds: readonly number[], width: number): number[] {
  const total = seconds.reduce((a, b) => a + Math.max(0, b), 0);
  if (total <= 0 || width <= 0) return seconds.map(() => 0);
  const exact = seconds.map((s) => (Math.max(0, s) / total) * width);
  const widths = exact.map(Math.floor);
  let left = width - widths.reduce((a, b) => a + b, 0);
  const byRemainder = exact.map((e, i) => i).sort((a, b) => exact[b]! - widths[b]! - (exact[a]! - widths[a]!) || a - b);
  for (const i of byRemainder) {
    if (left <= 0) break;
    widths[i]!++;
    left--;
  }
  for (let i = 0; i < widths.length; i++) {
    if (seconds[i]! <= 0 || widths[i]! > 0) continue;
    let widest = 0;
    for (let j = 1; j < widths.length; j++) if (widths[j]! > widths[widest]!) widest = j;
    if (widths[widest]! <= 1) break;
    widths[widest]!--;
    widths[i] = 1;
  }
  return widths;
}

/** `Z1 8%  Z2 31%  …`: each zone's share of the total, rounded. */
export function zoneShares(seconds: readonly number[]): string[] {
  const total = seconds.reduce((a, b) => a + Math.max(0, b), 0);
  return seconds.map((s, i) => `Z${i + 1} ${total > 0 ? Math.round((Math.max(0, s) / total) * 100) : 0}%`);
}

/** Rows the strip takes: the bar and the label row. */
export const ZONE_STRIP_ROWS = 2;
/** The blank line above the strip, when there's room for it. */
export const ZONE_STRIP_GAP = 1;

/** Time in zones as one bar split by zone, each in its colour, with each zone's share below. */
export function ZoneStrip(props: { seconds: readonly number[]; width: number }) {
  const widths = zoneStripWidths(props.seconds, props.width);
  return (
    <Box flexDirection="column" width={props.width}>
      <Text wrap="truncate">
        {widths.map((w, i) =>
          w > 0 ? (
            <Text key={i} color={zoneColor(i)}>
              {"█".repeat(w)}
            </Text>
          ) : null,
        )}
      </Text>
      <Text wrap="truncate-end">
        {zoneShares(props.seconds).map((label, i) => (
          <Text key={i}>
            {i > 0 ? "  " : ""}
            <Text color={zoneColor(i)}>{label.split(" ")[0]}</Text>
            <Text dimColor> {label.split(" ")[1]}</Text>
          </Text>
        ))}
      </Text>
    </Box>
  );
}
