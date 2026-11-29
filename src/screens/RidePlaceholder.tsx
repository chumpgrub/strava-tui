import { Box, Text, useInput } from "ink";
import type { KeyHelp } from "../components/HelpOverlay.js";
import type { CachedGear, Repo } from "../db/repo.js";
import { distance, duration, rideDate } from "../format.js";
import type { Units } from "../config.js";

export const RIDE_KEYS: KeyHelp = [
  ["o", "open on strava.com"],
  ["Esc", "back to the feed"],
];

export const stravaActivityUrl = (id: number) => `https://www.strava.com/activities/${id}`;

/** Stand-in ride view until ride detail lands (milestone 3). */
export function RidePlaceholder(props: {
  id: number;
  repo: Repo;
  gear: readonly CachedGear[];
  units: Units;
  now: Date;
  openBrowser: (url: string) => unknown;
  onBack: () => void;
  isActive: boolean;
}) {
  const ride = props.repo.getActivity(props.id);
  useInput(
    (input, key) => {
      if (key.escape) props.onBack();
      else if (input === "o") void Promise.resolve(props.openBrowser(stravaActivityUrl(props.id))).catch(() => undefined);
    },
    { isActive: props.isActive },
  );
  if (!ride) return <Text>This ride is no longer cached. Press Esc to go back.</Text>;
  const bike = ride.gearId ? (props.gear.find((g) => g.id === ride.gearId)?.name ?? "unknown bike") : "no bike";
  const time = ride.startDateLocal.slice(11, 16);
  return (
    <Box flexDirection="column">
      <Text bold>{ride.name}</Text>
      <Text>
        {rideDate(ride.startDateLocal, props.now)} {time} · {ride.sportType} · {bike}
      </Text>
      <Text dimColor>
        {distance(ride.distanceM, props.units)} · {duration(ride.movingTimeS)}
      </Text>
      <Box marginTop={1}>
        <Text dimColor>
          Full ride detail isn't available yet. Press <Text color="cyan">o</Text> to open it on strava.com, or{" "}
          <Text color="cyan">Esc</Text> to go back.
        </Text>
      </Box>
    </Box>
  );
}
