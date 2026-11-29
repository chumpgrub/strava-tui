import { Box, Text } from "ink";
import { memo } from "react";
import { type Cell, toRuns } from "../render/braille.js";

const Row = memo(function Row(props: { gutter?: string; cells: readonly Cell[]; overlay?: number }) {
  const runs = toRuns(props.cells, props.overlay);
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

/** Braille cells as Ink rows, with an optional dim label gutter and an inverse overlay column (the cursor). */
export function BrailleView(props: { cells: readonly (readonly Cell[])[]; gutter?: readonly string[]; overlay?: number }) {
  return (
    <Box flexDirection="column">
      {props.cells.map((row, i) => (
        <Row key={i} cells={row} gutter={props.gutter?.[i]} overlay={props.overlay} />
      ))}
    </Box>
  );
}
