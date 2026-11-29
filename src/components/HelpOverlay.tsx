import { Box, Text } from "ink";

const KEYS: [string, string][] = [
  ["?", "toggle this help"],
  ["Esc", "close help"],
  ["q / Ctrl+C", "quit"],
];

export function HelpOverlay() {
  return (
    <Box flexDirection="column" borderStyle="round" paddingX={2} paddingY={1}>
      <Text bold>Keys</Text>
      {KEYS.map(([k, d]) => (
        <Box key={k}>
          <Box width={14}>
            <Text color="cyan">{k}</Text>
          </Box>
          <Text>{d}</Text>
        </Box>
      ))}
    </Box>
  );
}
