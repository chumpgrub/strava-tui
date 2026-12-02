import { Box, Text } from "ink";
import { hrZones, powerZones, timeInZones } from "../../analysis/zones.js";
import type { AthleteZones } from "../../api/types.js";
import { FRAME, Frame } from "../../components/Frame.js";
import { ZoneBars } from "../../components/ZoneBars.js";
import type { RideDetailState } from "../../hooks/useRideDetail.js";
import { isIndoor } from "../../ride.js";
import { Muted, pending } from "./common.js";

/** Side by side needs this many screen columns. */
const SIDE_BY_SIDE_MIN_SCREEN = 100;

export function Zones(props: {
  rd: RideDetailState;
  width: number;
  /** The tab's height: stacked frames that don't fit it give way to unframed sections. */
  height: number;
  /** The terminal width, which decides whether the two sections sit side by side. */
  screenColumns: number;
  zones: AthleteZones | undefined;
  configFtp: number | undefined;
  stravaFtp: number | null;
}) {
  const { data, loading, status } = props.rd;
  if (!data) return null;
  const wait = pending(data.streamsFetchedAt !== null, loading, status.error);
  if (wait) return wait;

  const indoor = isIndoor(data.ride);
  const sideBySide = indoor && props.screenColumns >= SIDE_BY_SIDE_MIN_SCREEN;
  const frameWidth = sideBySide ? Math.floor((props.width - 1) / 2) : props.width;
  const inner = frameWidth - FRAME;

  const time = props.rd.stream("time");
  const heartrate = props.rd.stream("heartrate");
  const hz = hrZones(props.zones);
  let hrBody: React.ReactNode;
  let hrRows = 1;
  if (!time || !heartrate || heartrate.length === 0) hrBody = <Muted>No heart-rate data for this ride.</Muted>;
  else if (!hz) hrBody = <Muted>No heart-rate zones set on Strava.</Muted>;
  else {
    hrBody = <ZoneBars zones={hz} seconds={timeInZones(time, heartrate, hz)} width={inner} color="red" />;
    hrRows = hz.length;
  }

  let powerBody: React.ReactNode = null;
  let powerRows = 0;
  if (indoor) {
    const watts = props.rd.stream("watts");
    const pz = powerZones({ configFtp: props.configFtp, zones: props.zones, stravaFtp: props.stravaFtp });
    powerRows = 1;
    if (!time || !watts || watts.length === 0) powerBody = <Muted>No power data for this ride.</Muted>;
    else if (!pz) powerBody = <Muted>No FTP known: set it on Strava, or with the `ftp` key in config.toml.</Muted>;
    else {
      powerBody = <ZoneBars zones={pz} seconds={timeInZones(time, watts, pz)} width={inner} color="yellow" />;
      powerRows = pz.length;
    }
  }

  // Stacked frames cost 2 rows each; when they don't fit, the sections go unframed (title, rows, a blank line between).
  const stackedRows = hrRows + FRAME + (powerBody === null ? 0 : powerRows + FRAME);
  if (!sideBySide && stackedRows > props.height) {
    return (
      <Box flexDirection="column">
        <Text bold>Heart-rate zones (bpm)</Text>
        {hrBody}
        {powerBody === null ? null : (
          <Box flexDirection="column" marginTop={1}>
            <Text bold>Power zones (W)</Text>
            {powerBody}
          </Box>
        )}
      </Box>
    );
  }

  // Side by side, both frames are as tall as the taller one.
  const height = sideBySide ? Math.max(hrRows, powerRows) + FRAME : undefined;
  const hr = (
    <Frame title="Heart-rate zones (bpm)" width={frameWidth} height={height}>
      {hrBody}
    </Frame>
  );
  const power =
    powerBody === null ? null : (
      <Frame title="Power zones (W)" width={frameWidth} height={height}>
        {powerBody}
      </Frame>
    );
  return (
    <Box flexDirection={sideBySide ? "row" : "column"} columnGap={sideBySide ? 1 : 0}>
      {hr}
      {power}
    </Box>
  );
}
