import { Box, Text, useInput } from "ink";
import { useState } from "react";
import { COLUMNS } from "../feed/columns.js";
import type { FeedSort, SortColumn } from "../feed/sort.js";

/** The menu's name for each sortable field, in column order. */
export const SORT_LABELS: Record<SortColumn, string> = {
  date: "Date",
  type: "Type",
  name: "Name",
  distance: "Distance",
  time: "Moving time",
  elevation: "Elevation",
  speed: "Speed",
  hr: "HR",
  power: "Power",
  pr: "PRs",
  effort: "RE",
};

/**
 * Modal list of every sortable field, shown or not: j/k and ↑/↓ move, Enter
 * sorts by the highlighted field (reversing it when it's already the sort),
 * Esc closes without changing the sort.
 */
export function SortMenu(props: { sort: FeedSort; onChoose: (column: SortColumn) => void; onCancel: () => void }) {
  const fields = COLUMNS.map((c) => c.id);
  const [at, setAt] = useState(() => Math.max(0, fields.indexOf(props.sort.column)));

  useInput((input, key) => {
    if (key.escape) return props.onCancel();
    if (key.return) return props.onChoose(fields[at]!);
    if (input === "j" || key.downArrow) setAt((i) => Math.min(i + 1, fields.length - 1));
    else if (input === "k" || key.upArrow) setAt((i) => Math.max(i - 1, 0));
  });

  return (
    <Box flexDirection="column" borderStyle="round" paddingX={1}>
      <Text bold>Sort by</Text>
      {fields.map((id, i) => (
        <Text key={id} color={i === at ? "cyan" : undefined} bold={i === at}>
          {i === at ? "› " : "  "}
          {SORT_LABELS[id]}
          {props.sort.column === id ? <Text color="yellow"> {props.sort.dir === "desc" ? "▼" : "▲"}</Text> : null}
        </Text>
      ))}
      <Text dimColor>↑/↓ move · Enter sort (again reverses) · Esc cancel</Text>
    </Box>
  );
}
