import stringWidth from "string-width";
import { describe, expect, test } from "vitest";
import type { FeedRide } from "../src/db/repo.js";
import { COLUMNS, layoutColumns, layoutWidth, MIN_NAME_WIDTH } from "../src/feed/columns.js";

// Colour must be on before Ink's chalk loads, so Ink is imported dynamically below.
process.env.FORCE_COLOR = "3"; // truecolor, so the hex highlight is emitted as-is
const { render } = await import("ink-testing-library");
const { MARKER_WIDTH, Table, headerTitle } = await import("../src/components/Table.js");
const { ThemeContext } = await import("../src/theme.js");

const NOW = new Date(2026, 10, 28, 12);
const ride = (id: number, over: Partial<FeedRide> = {}): FeedRide => ({
  id,
  sportType: "Ride",
  name: `Ride ${id}`,
  startDateUtc: "2026-11-27T08:00:00Z",
  startDateLocal: "2026-11-27T08:00:00Z",
  distanceM: 40_000,
  movingTimeS: 5400,
  elevationGainM: 500,
  avgSpeedMps: 7.4,
  avgHr: null, // a muted cell inside the highlight
  avgWatts: null,
  trainer: false,
  gearId: null,
  prCount: 0,
  sufferScore: 55,
  kilojoules: null,
  ...over,
});

const BG_ON = "\u001b[48;2;56;56;56m"; // #383838
const BG_OFF = "\u001b[49m";
const strip = (s: string) => s.replace(/\u001b\[[0-9;]*m/g, "");

describe("Table selection highlight", () => {
  test("the selected row's background (from the theme) spans every column and gap", () => {
    const layout = layoutColumns(118 - MARKER_WIDTH);
    const ui = render(
      <ThemeContext.Provider value={{ selectedBg: "#383838" }}>
        <Table rides={[ride(1), ride(2), ride(3)]} layout={layout} units="metric" now={NOW} selectedIndex={1} offset={0} height={3} />
      </ThemeContext.Provider>,
    );
    const lines = ui.lastFrame()!.split("\n");
    const sel = lines.find((l) => strip(l).includes("Ride 2"))!;
    const other = lines.find((l) => strip(l).includes("Ride 1"))!;
    expect(strip(sel).startsWith("›")).toBe(true);
    expect(other).not.toContain(BG_ON);

    // Every visible cell of the row, from the marker to the last column, is on the background.
    const width = MARKER_WIDTH + layoutWidth(layout);
    let painted = 0;
    let on = false;
    for (const part of sel.split(/(\u001b\[[0-9;]*m)/)) {
      if (part === BG_ON) on = true;
      else if (part === BG_OFF) on = false;
      else if (!part.startsWith("\u001b")) painted += on ? stringWidth(part) : 0; // cells, so the 2-cell emoji counts as 2
    }
    expect(painted).toBe(width);
    ui.unmount();
  });
});

const UNDERLINE_ON = "\u001b[4m";

describe("Table header", () => {
  const layout = layoutColumns(158 - MARKER_WIDTH);
  const header = (props: { sort?: { column: "date" | "hr" | "name" | "elevation"; dir: "asc" | "desc" }; cursor?: "date" | "hr" | "name" | "elevation" }) => {
    const ui = render(<Table rides={[ride(1)]} layout={layout} units="metric" now={NOW} selectedIndex={0} offset={0} height={1} {...props} />);
    const line = ui.lastFrame()!.split("\n")[0]!;
    ui.unmount();
    return line;
  };

  test("the default sort shows Date ▼", () => {
    expect(strip(header({}))).toContain("Date ▼");
  });

  test("the arrow sits after left-aligned titles and before right-aligned ones", () => {
    expect(strip(header({ sort: { column: "hr", dir: "desc" } }))).toContain("▼HR");
    expect(strip(header({ sort: { column: "elevation", dir: "asc" } }))).toContain("▲Elev");
    expect(strip(header({ sort: { column: "name", dir: "asc" } }))).toContain("Name ▲");
    expect(strip(header({ sort: { column: "hr", dir: "desc" } }))).not.toContain("Date ▼");
  });

  test("the cursor column's title is underlined, and only that one", () => {
    const line = header({ cursor: "elevation" });
    const underlined = [...line.matchAll(/\u001b\[4m([^\u001b]*)/g)].map((m) => m[1]);
    expect(line).toContain(UNDERLINE_ON);
    expect(underlined).toEqual(["Elev"]);
  });

  test("every title fits its column with the arrow", () => {
    for (const c of COLUMNS) {
      if (c.id === "name") continue;
      for (const dir of ["asc", "desc"] as const) {
        expect(stringWidth(headerTitle(c, { column: c.id, dir })), c.id).toBeLessThanOrEqual(c.width);
      }
    }
    expect(COLUMNS.map((c) => c.id)).toContain("type");
    // the name column is never narrower than this
    expect(stringWidth(headerTitle(COLUMNS.find((c) => c.id === "name")!, { column: "name", dir: "asc" }))).toBeLessThanOrEqual(MIN_NAME_WIDTH);
  });
});
