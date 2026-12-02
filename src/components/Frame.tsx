import { Box, Text } from "ink";

/** Columns and rows a titled border takes from what it wraps. */
export const FRAME = 2;

/**
 * A dimmed rounded border with `title` set into its top edge. `height` is the
 * outer height, borders included. `bare` draws neither title nor border but
 * keeps the same element tree, so switching it doesn't remount the children
 * (and lose, say, a focused text input's state).
 */
export function Frame(props: { title: string; width: number; height?: number; bare?: boolean; children: React.ReactNode }) {
  const { title, width, bare } = props;
  const label = title.slice(0, Math.max(0, width - 5));
  return (
    <Box flexDirection="column" width={width} height={props.height}>
      {bare ? null : (
        <Text wrap="truncate">
          <Text color="gray" dimColor>
            ╭─{" "}
          </Text>
          <Text dimColor bold>
            {label}
          </Text>
          <Text color="gray" dimColor>
            {" "}
            {"─".repeat(Math.max(0, width - 5 - label.length))}╮
          </Text>
        </Text>
      )}
      <Box
        flexDirection="column"
        flexGrow={1}
        borderStyle={bare ? undefined : "round"}
        borderTop={false}
        borderColor="gray"
        borderDimColor
      >
        {props.children}
      </Box>
    </Box>
  );
}
