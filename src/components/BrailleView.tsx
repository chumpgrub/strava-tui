import { Box, Text } from "ink";
import { memo } from "react";
import { type Cell, toRuns } from "../render/braille.js";

export interface Mark {
  row: number;
  col: number;
  ch: string;
}

const Row = memo(function Row(props: { gutter?: string; cells: readonly Cell[]; overlay?: number; markCol?: number; markCh?: string }) {
  const runs = toRuns(props.cells, props.overlay, props.markCol !== undefined && props.markCh !== undefined ? { col: props.markCol, ch: props.markCh } : undefined);
  return (
    <Text wrap="truncate">
      {props.gutter !== undefined ? <Text dimColor>{props.gutter}</Text> : null}
      {runs.map((r, i) => (
        <Text key={i} color={r.color} inverse={r.inverse}>
          {r.text}
        </Text>
      ))}
    </Text>
  );
});

/**
 * Braille cells as Ink rows, with an optional dim label gutter, an inverse
 * overlay column (the chart cursor) and an inverse single-cell mark (the map
 * cursor). Only the marked row re-renders when the mark moves.
 */
export function BrailleView(props: { cells: readonly (readonly Cell[])[]; gutter?: readonly string[]; overlay?: number; mark?: Mark | null }) {
  const { mark } = props;
  return (
    <Box flexDirection="column">
      {props.cells.map((row, i) => (
        <Row
          key={i}
          cells={row}
          gutter={props.gutter?.[i]}
          overlay={props.overlay}
          markCol={mark && mark.row === i ? mark.col : undefined}
          markCh={mark && mark.row === i ? mark.ch : undefined}
        />
      ))}
    </Box>
  );
}
