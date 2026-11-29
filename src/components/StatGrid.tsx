import { Box, Text } from "ink";

export interface Stat {
  label: string;
  value: string;
  /** Unavailable or still loading: shown dimmed. */
  muted?: boolean;
}

const CELL_WIDTH = 24;
const LABEL_WIDTH = 13;

/** Rows the grid takes for `count` stats at `width`. */
export const statGridRows = (count: number, width: number) => Math.ceil(count / Math.max(1, Math.floor(width / CELL_WIDTH)));

/** Label/value pairs laid out in as many columns as fit. */
export function StatGrid(props: { stats: readonly Stat[]; width: number }) {
  const perRow = Math.max(1, Math.floor(props.width / CELL_WIDTH));
  const rows: Stat[][] = [];
  for (let i = 0; i < props.stats.length; i += perRow) rows.push(props.stats.slice(i, i + perRow));
  return (
    <Box flexDirection="column">
      {rows.map((row, i) => (
        <Box key={i}>
          {row.map((s) => (
            <Box key={s.label} width={CELL_WIDTH}>
              <Box width={LABEL_WIDTH} flexShrink={0}>
                <Text dimColor wrap="truncate-end">
                  {s.label}
                </Text>
              </Box>
              <Text bold={!s.muted} dimColor={s.muted} wrap="truncate-end">
                {s.value}
              </Text>
            </Box>
          ))}
        </Box>
      ))}
    </Box>
  );
}
