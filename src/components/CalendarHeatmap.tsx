import { DAY_INITIALS } from "../feed/calendar.js";
import type { Cell } from "../render/braille.js";
import { BrailleView } from "./BrailleView.js";
import { Frame } from "./Frame.js";

/** The calendar panel: `calendarCells` rows under a day-initial gutter, lined up with the weekly chart. */
export function CalendarHeatmap(props: { cells: readonly (readonly Cell[])[]; width: number }) {
  return (
    <Frame title="Calendar" width={props.width}>
      <BrailleView cells={props.cells} gutter={DAY_INITIALS.map((d) => `${d} `)} />
    </Frame>
  );
}
