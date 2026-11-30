import { Box, Text } from "ink";
import type { Units } from "../config.js";
import type { FeedRide } from "../db/repo.js";
import { type ColumnSpec, GAP, type Layout, layoutWidth, rideCells } from "../feed/columns.js";
import { DEFAULT_SORT, type FeedSort, type SortColumn } from "../feed/sort.js";
import { useTheme } from "../theme.js";

/** Selection marker plus its gap, outside the column layout. */
export const MARKER_WIDTH = 2;

function Row(props: { ride: FeedRide; layout: Layout; units: Units; now: Date; selected: boolean }) {
  const cells = rideCells(props.ride, props.units, props.now);
  const theme = useTheme();
  // The highlight spans the whole row (marker, every column and the gaps) so the
  // eye can follow it across; the › marker keeps it visible without colour.
  return (
    <Box width={MARKER_WIDTH + layoutWidth(props.layout)} backgroundColor={props.selected ? theme.selectedBg : undefined}>
      <Box width={MARKER_WIDTH}>
        <Text color="#fc4c02" bold>
          {props.selected ? "›" : " "}
        </Text>
      </Box>
      {props.layout.columns.map((c, i) => {
        const cell = cells[c.id];
        return (
          <Box
            key={c.id}
            width={c.id === "name" ? props.layout.nameWidth : c.width}
            marginLeft={i === 0 ? 0 : GAP}
            justifyContent={c.align === "right" ? "flex-end" : "flex-start"}
            flexShrink={0}
          >
            <Text
              wrap="truncate-end"
              dimColor={cell.muted}
              bold={props.selected && c.id === "name"}
            >
              {cell.text}
            </Text>
          </Box>
        );
      })}
    </Box>
  );
}

/** A column title with the sort arrow on the side away from its values: `Date ▼`, `▼HR`. */
export function headerTitle(c: ColumnSpec, sort: FeedSort): string {
  if (c.id !== sort.column) return c.title;
  const arrow = sort.dir === "desc" ? "▼" : "▲";
  return c.align === "right" ? `${arrow}${c.title}` : `${c.title} ${arrow}`;
}

/** Renders only the visible window of rows. */
export function Table(props: {
  rides: readonly FeedRide[];
  layout: Layout;
  units: Units;
  now: Date;
  selectedIndex: number;
  offset: number;
  height: number;
  /** Defaults to newest first. */
  sort?: FeedSort;
  /** Underlined header column; none when omitted. */
  cursor?: SortColumn;
}) {
  const sort = props.sort ?? DEFAULT_SORT;
  const visible = props.rides.slice(props.offset, props.offset + props.height);
  return (
    <Box flexDirection="column">
      <Box>
        <Box width={MARKER_WIDTH} />
        {props.layout.columns.map((c, i) => (
          <Box
            key={c.id}
            width={c.id === "name" ? props.layout.nameWidth : c.width}
            marginLeft={i === 0 ? 0 : GAP}
            justifyContent={c.align === "right" ? "flex-end" : "flex-start"}
            flexShrink={0}
          >
            <Text bold dimColor wrap="truncate-end" underline={c.id === props.cursor}>
              {headerTitle(c, sort)}
            </Text>
          </Box>
        ))}
      </Box>
      {visible.map((r, i) => (
        <Row
          key={r.id}
          ride={r}
          layout={props.layout}
          units={props.units}
          now={props.now}
          selected={props.offset + i === props.selectedIndex}
        />
      ))}
    </Box>
  );
}
