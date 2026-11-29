import { Box, Text } from "ink";
import type { Snapshot } from "../api/rateLimit.js";
import { budgetPair } from "../api/rateLimit.js";

export function StatusBar(props: { usage?: Snapshot; offline: boolean; error?: string }) {
  const pair = props.usage && budgetPair(props.usage);
  const usage = pair
    ? `API 15m ${pair.short.usage}/${pair.short.limit} · day ${pair.daily.usage}/${pair.daily.limit}`
    : "API usage: —";
  return (
    <Box borderStyle="single" borderTop borderBottom={false} borderLeft={false} borderRight={false} paddingX={1}>
      <Box flexGrow={1}>
        <Text dimColor>{usage}</Text>
        {props.usage?.lockedUntil && <Text color="red"> · rate limited</Text>}
        {props.offline && <Text color="yellow"> · offline</Text>}
        {props.error && <Text color="red"> · {props.error}</Text>}
      </Box>
      <Text dimColor>? help · q quit</Text>
    </Box>
  );
}
