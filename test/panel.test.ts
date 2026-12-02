import { describe, expect, test } from "vitest";
import { panelStatsLine, peakLabel } from "../src/components/WeeklyChart.js";
import { tileWidths } from "../src/components/Tiles.js";
import { calendarCells, NO_RIDE, shadeLevel } from "../src/feed/calendar.js";
import { type CardActivity, cardLines, lineText } from "../src/feed/card.js";
import { barStart } from "../src/render/bars.js";
import { rowText, toRuns } from "../src/render/braille.js";
import { dayNumber } from "../src/format.js";

const NOW = new Date(2026, 10, 28, 12, 0, 0); // Sat 28 Nov 2026
const day = (s: string) => dayNumber({ year: Number(s.slice(0, 4)), month: Number(s.slice(5, 7)), day: Number(s.slice(8, 10)) });

describe("panel chart", () => {
  const span = { fromDay: day("2026-07-27"), toDay: day("2026-11-28") };

  test("stats line: this week, then the average over the weeks in view and their months", () => {
    const weeks = Array.from({ length: 18 }, (_, i) => (i === 17 ? 12.4 * 1609.344 : 0));
    weeks[0] = 940 * 1609.344 - weeks[17]!;
    expect(panelStatsLine(weeks, weeks[17]!, span, "distance", "imperial")).toBe("this week 12.4 mi · avg 52.2 mi/wk · Jul–Nov");
  });

  test("stats line without the current week", () => {
    const past = { fromDay: day("2024-03-01"), toDay: day("2024-10-31") };
    expect(panelStatsLine([3600 * 4, 3600 * 2], null, past, "time", "metric")).toBe("avg 3.0 h/wk · Mar–Oct");
  });

  test("peak label follows the metric", () => {
    expect(peakLabel([0, 12 * 3600], 1, 20, "metric", "time")).toEqual({ col: 1, text: "12 h" });
    expect(peakLabel([2500, 0], 1, 20, "imperial", "elevation")?.text).toBe("8,202 ft");
  });
});

describe("tiles", () => {
  test("widths fit each tile's value and label, sharing the spare columns", () => {
    const t = [
      { value: "42", label: "rides" },
      { value: "61 h", label: "time" },
      { value: "198 W", label: "avg power", strava: true },
      { value: "52k", label: "kJ", strava: true },
    ];
    const w = tileWidths(t, 38);
    expect(w[2]).toBeGreaterThanOrEqual(10); // a space and "avg power"
    expect(w.reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(38);
  });
});

describe("calendar", () => {
  // Two weeks from Mon 16 Nov 2026; today is Sat 28 Nov
  const first = day("2026-11-16");
  const bounds = { fromDay: first, toDay: day("2026-11-28") };

  test("levels relative to the largest day", () => {
    expect(shadeLevel(80, 80)).toBe(4);
    expect(shadeLevel(30, 80)).toBe(2);
    expect(shadeLevel(20, 80)).toBe(1);
    expect(shadeLevel(0, 80)).toBe(0);
    const days = new Map([
      [day("2026-11-21"), 80_000],
      [day("2026-11-24"), 30_000],
    ]);
    const cells = calendarCells(days, first, 2, 1, bounds, null);
    expect(rowText(cells[5]!)).toBe(`█ ${NO_RIDE}`); // Saturdays: 21st ridden, 28th not
    expect(rowText(cells[1]!)).toBe(`${NO_RIDE} ▒`); // Tuesdays: 17th not, 24th at 30 of 80
  });

  test("empty days are muted dots, future days blank", () => {
    const cells = calendarCells(new Map(), first, 2, 1, bounds, null);
    expect(cells[0]![0]).toMatchObject({ ch: NO_RIDE });
    expect(rowText(cells[6]!)).toBe(`${NO_RIDE}  `); // Sunday 29 Nov is after today
    expect(cells.every((r) => r.length === 3)).toBe(true);
  });

  test("days before the range are blank", () => {
    const cells = calendarCells(new Map(), first, 1, 1, { fromDay: day("2026-11-19"), toDay: day("2026-11-22") }, null);
    expect(cells.map((r) => rowText(r)).join("")).toBe(`   ${NO_RIDE}${NO_RIDE}${NO_RIDE}${NO_RIDE}`);
  });

  test("weeks line up with the chart's bars", () => {
    const days = new Map([[day("2026-11-23"), 1000]]);
    const cells = calendarCells(days, first, 2, 3, bounds, null);
    expect(cells[0]!).toHaveLength(2 * 4 - 1);
    expect(rowText(cells[0]!).slice(barStart(1, 3), barStart(1, 3) + 3)).toBe("███");
  });

  test("the selected day is inverse", () => {
    const sel = day("2026-11-24");
    const days = new Map([[sel, 1000]]);
    const cells = calendarCells(days, first, 2, 1, bounds, sel);
    expect(cells[1]![2]).toMatchObject({ ch: "█", inverse: true });
    expect(toRuns(cells[1]!).some((r) => r.inverse && r.text === "█")).toBe(true);
  });
});

describe("ride card", () => {
  function act(over: Partial<CardActivity> = {}): CardActivity {
    return {
      sportType: "Ride",
      trainer: false,
      startDateLocal: "2026-11-24T08:00:00Z",
      distanceM: 40_000,
      elevationGainM: 500,
      avgSpeedMps: 18.2 / 2.236936,
      maxSpeedMps: 38.4 / 2.236936,
      avgHr: 142,
      maxHr: 171,
      avgWatts: 150,
      weightedAvgWatts: 170,
      prCount: 3,
      sufferScore: 88,
      raw: {},
      ...over,
    };
  }
  const text = (a: CardActivity, gear: string | null = "Tarmac") => cardLines(a, gear, "imperial", NOW).map(lineText);

  test("road ride: speeds, HR, effort and PRs", () => {
    expect(text(act())).toEqual(["Tue 24 Nov · road · Tarmac", "18.2 mph · max 38.4 mph", "HR 142 / 171 · RE 88 · ★ 3 PRs"]);
  });

  test("mtb: climbing per distance, then speed", () => {
    const t = text(act({ sportType: "MountainBikeRide", distanceM: 10 * 1609.344, elevationGainM: 1120 / 3.28084 }));
    expect(t[0]).toBe("Tue 24 Nov · mtb · Tarmac");
    expect(t[1]).toBe("112 ft/mi · 18.2 mph");
  });

  test("indoor: power and energy, no speed", () => {
    const t = text(act({ sportType: "VirtualRide", avgWatts: 212, weightedAvgWatts: 228, raw: { kilojoules: 640 } }));
    expect(t[1]).toBe("212 W · 228 W wtd · 640 kJ");
    const missing = cardLines(act({ sportType: "VirtualRide", avgWatts: null, weightedAvgWatts: null }), null, "imperial", NOW)[1]!;
    expect(lineText(missing)).toBe("— W · — W wtd · — kJ");
    expect(missing.filter((p) => p.text === "—").every((p) => p.muted)).toBe(true);
  });

  test("missing heart rate and zero PRs", () => {
    const line = cardLines(act({ avgHr: null, maxHr: null, prCount: 0 }), null, "imperial", NOW)[2]!;
    expect(lineText(line)).toBe("HR — / — · RE 88");
    expect(line.filter((p) => p.text === "—")).toHaveLength(2);
    expect(text(act({ prCount: 1 }))[2]).toContain("★ 1 PR");
  });

  test("a ride without a bike leaves the bike out", () => {
    expect(text(act(), null)[0]).toBe("Tue 24 Nov · road");
  });

  test("power is never shown for outdoor rides", () => {
    expect(text(act()).join(" ")).not.toContain(" W");
  });
});
