import { Box, Text } from "ink";
import { useTheme } from "../theme.js";
import { MARKER_WIDTH } from "./Table.js";

export interface Column<Id extends string = string> {
  id: Id;
  title: string;
  /** Fixed width; 0 takes the remaining width. */
  width: number;
  align: "left" | "right";
}

export interface Cell {
  text: string;
  muted?: boolean;
  color?: string;
}

export const MISSING: Cell = { text: "—", muted: true };
export const BLANK: Cell = { text: "" };

const GAP = 1;

export interface FittedColumns<Id extends string> {
  columns: Column<Id>[];
  flexWidth: number;
  /** The columns' width, the marker not included. */
  width: number;
}

/**
 * Columns that fit a table `tableWidth` cells wide, the `›` marker included:
 * drop `dropOrder` columns until the flexible column gets at least `minFlex`
 * cells, and give it the rest.
 */
export function fitColumns<Id extends string>(
  all: readonly Column<Id>[],
  dropOrder: readonly Id[],
  tableWidth: number,
  minFlex = 12,
): FittedColumns<Id> {
  const width = tableWidth - MARKER_WIDTH;
  const dropped = new Set<Id>();
  const visible = () => all.filter((c) => !dropped.has(c.id));
  const flex = () => {
    const cols = visible();
    return width - cols.reduce((s, c) => s + c.width, 0) - GAP * (cols.length - 1);
  };
  for (const id of dropOrder) {
    if (flex() >= minFlex) break;
    dropped.add(id);
  }
  const columns = visible();
  const flexWidth = Math.max(1, flex());
  const hasFlex = columns.some((c) => c.width === 0);
  const used = columns.reduce((s, c) => s + (c.width === 0 ? flexWidth : c.width), 0) + GAP * (columns.length - 1);
  return { columns, flexWidth, width: hasFlex ? used : Math.min(used, width) };
}

function CellBox(props: { col: Column; flexWidth: number; first: boolean; children: React.ReactNode }) {
  return (
    <Box
      width={props.col.width === 0 ? props.flexWidth : props.col.width}
      marginLeft={props.first ? 0 : GAP}
      justifyContent={props.col.align === "right" ? "flex-end" : "flex-start"}
      flexShrink={0}
    >
      {props.children}
    </Box>
  );
}

/** A scrolling table with a full-width highlighted, ›-marked selection. */
export function DataTable<Id extends string>(props: {
  fitted: FittedColumns<Id>;
  rows: readonly Record<Id, Cell>[];
  selectedIndex: number;
  offset: number;
  height: number;
}) {
  const theme = useTheme();
  const { columns, flexWidth } = props.fitted;
  const visible = props.rows.slice(props.offset, props.offset + props.height);
  return (
    <Box flexDirection="column">
      <Box>
        <Box width={MARKER_WIDTH} />
        {columns.map((c, i) => (
          <CellBox key={c.id} col={c} flexWidth={flexWidth} first={i === 0}>
            <Text bold dimColor wrap="truncate-end">
              {c.title}
            </Text>
          </CellBox>
        ))}
      </Box>
      {visible.map((row, i) => {
        const selected = props.offset + i === props.selectedIndex;
        return (
          <Box
            key={props.offset + i}
            width={MARKER_WIDTH + props.fitted.width}
            backgroundColor={selected ? theme.selectedBg : undefined}
          >
            <Box width={MARKER_WIDTH}>
              <Text color="#fc4c02" bold>
                {selected ? "›" : " "}
              </Text>
            </Box>
            {columns.map((c, j) => {
              const cell = row[c.id];
              return (
                <CellBox key={c.id} col={c} flexWidth={flexWidth} first={j === 0}>
                  <Text wrap="truncate-end" dimColor={cell.muted} color={cell.color}>
                    {cell.text}
                  </Text>
                </CellBox>
              );
            })}
          </Box>
        );
      })}
    </Box>
  );
}
