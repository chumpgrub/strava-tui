import { Box, Text } from "ink";

export type KeyHelp = readonly (readonly [string, string])[];

const GLOBAL_KEYS: KeyHelp = [
  ["?", "toggle this help"],
  ["Esc", "close help"],
  ["r", "sync with Strava now"],
  ["q / Ctrl+C", "quit"],
];

function KeyList(props: { title: string; keys: KeyHelp }) {
  return (
    <Box flexDirection="column" marginRight={4}>
      <Text bold>{props.title}</Text>
      {props.keys.map(([k, d]) => (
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

export function HelpOverlay(props: { screenTitle?: string; screenKeys?: KeyHelp }) {
  return (
    <Box borderStyle="round" paddingX={2} paddingY={1} flexWrap="wrap">
      <KeyList title="Keys" keys={GLOBAL_KEYS} />
      {props.screenKeys && props.screenKeys.length > 0 && (
        <KeyList title={props.screenTitle ?? "This screen"} keys={props.screenKeys} />
      )}
    </Box>
  );
}
