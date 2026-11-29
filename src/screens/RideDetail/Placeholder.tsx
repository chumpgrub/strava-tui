import { Text } from "ink";

export function Placeholder(props: { what: string }) {
  return <Text dimColor>{props.what} isn't available yet. It's coming in a later version of strava-tui.</Text>;
}
