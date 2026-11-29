import { Box, Text } from "ink";
import { hrZones, powerZones, timeInZones } from "../../analysis/zones.js";
import type { AthleteZones } from "../../api/types.js";
import { ZoneBars } from "../../components/ZoneBars.js";
import type { RideDetailState } from "../../hooks/useRideDetail.js";
import { isIndoor } from "../../ride.js";
import { Muted, pending } from "./common.js";

function Section(props: { title: string; children: React.ReactNode }) {
  return (
    <Box flexDirection="column" marginBottom={1}>
      <Text bold>{props.title}</Text>
      {props.children}
    </Box>
  );
}

export function Zones(props: {
  rd: RideDetailState;
  width: number;
  zones: AthleteZones | undefined;
  configFtp: number | undefined;
  stravaFtp: number | null;
}) {
  const { data, loading, status } = props.rd;
  if (!data) return null;
  const wait = pending(data.streamsFetchedAt !== null, loading, status.error);
  if (wait) return wait;

  const time = props.rd.stream("time");
  const heartrate = props.rd.stream("heartrate");
  const hz = hrZones(props.zones);
  let hrBody: React.ReactNode;
  if (!time || !heartrate || heartrate.length === 0) hrBody = <Muted>No heart-rate data for this ride.</Muted>;
  else if (!hz) hrBody = <Muted>No heart-rate zones set on Strava.</Muted>;
  else hrBody = <ZoneBars zones={hz} seconds={timeInZones(time, heartrate, hz)} width={props.width} color="red" />;

  let powerSection: React.ReactNode = null;
  if (isIndoor(data.ride)) {
    const watts = props.rd.stream("watts");
    const pz = powerZones({ configFtp: props.configFtp, zones: props.zones, stravaFtp: props.stravaFtp });
    let body: React.ReactNode;
    if (!time || !watts || watts.length === 0) body = <Muted>No power data for this ride.</Muted>;
    else if (!pz) body = <Muted>No FTP known: set it on Strava, or with the `ftp` key in config.toml.</Muted>;
    else body = <ZoneBars zones={pz} seconds={timeInZones(time, watts, pz)} width={props.width} color="yellow" />;
    powerSection = <Section title="Power zones (W)">{body}</Section>;
  }

  return (
    <Box flexDirection="column">
      <Section title="Heart-rate zones (bpm)">{hrBody}</Section>
      {powerSection}
    </Box>
  );
}
