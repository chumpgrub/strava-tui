import { describe, expect, test } from "vitest";
import { weekWindow } from "../src/feed/lens.js";
import { feedLayout, panelLayout, panelWidth, SHELL_ROWS, SLIM_TABLE_MIN } from "../src/feed/layout.js";
import { INITIAL_FEED_STATE, withSort } from "../src/feed/state.js";
import { FRAME } from "../src/components/Frame.js";

describe("panel width", () => {
  test("not shown under 120 columns", () => {
    expect(panelWidth(119)).toBe(0);
    expect(panelWidth(100)).toBe(0);
  });

  test("40% of the feed's width, between 40 and 64, leaving the table at least 77", () => {
    const table = (columns: number) => columns - 2 - 1 - panelWidth(columns);
    expect(panelWidth(120)).toBe(40);
    expect(table(120)).toBe(SLIM_TABLE_MIN);
    expect(panelWidth(160)).toBe(63); // floor(0.4 × 158)
    expect(table(160)).toBe(94);
    expect(panelWidth(200)).toBe(64);
    expect(table(200)).toBe(133);
  });
});

describe("panel height", () => {
  test("too short for the panel at 20 rows", () => {
    expect(panelLayout(20)).toBeNull();
  });

  test("24 rows: chart only, no map, no calendar", () => {
    expect(panelLayout(24)).toEqual({ barRows: 5, calendarRows: 0, mapRows: 0 });
  });

  test("30 rows: the map, but no calendar", () => {
    expect(panelLayout(30)).toEqual({ barRows: 5, calendarRows: 0, mapRows: 6 });
  });

  test("50 rows: everything, the map capped at 12", () => {
    expect(panelLayout(50)).toEqual({ barRows: 5, calendarRows: 9, mapRows: 12 });
  });

  test("a short panel gives up chart rows first", () => {
    expect(panelLayout(21)).toEqual({ barRows: 2, calendarRows: 0, mapRows: 0 });
    expect(panelLayout(22)?.barRows).toBe(3);
  });

  test("the parts never exceed the feed's height", () => {
    for (let rows = 21; rows <= 80; rows++) {
      const p = panelLayout(rows)!;
      const used = FRAME + 2 + (FRAME + 3 + p.barRows) + p.calendarRows + (FRAME + 3 + p.mapRows);
      expect(used).toBeLessThanOrEqual(rows - SHELL_ROWS);
    }
  });

  test("beside the panel the table takes the full height", () => {
    expect(feedLayout(40, 0, true)).toEqual({ step: "panel", barRows: 0, tableRows: 40 - SHELL_ROWS - FRAME - 1 });
    expect(feedLayout(40, 1, true).tableRows).toBe(40 - SHELL_ROWS - FRAME - 2);
  });
});

describe("week window", () => {
  // 48 weeks, Mondays 7 days apart
  const range = { first: 1000, last: 1000 + 47 * 7 };
  const week = (i: number) => range.first + i * 7;

  test("no selection: the latest weeks", () => {
    expect(weekWindow(range, null, 5, 18)).toEqual({ firstWeek: week(30), count: 18, selected: null, offset: 0 });
  });

  test("a selected week in view doesn't pan", () => {
    expect(weekWindow(range, week(40), 0, 18)).toEqual({ firstWeek: week(30), count: 18, selected: 10, offset: 0 });
  });

  test("a selected week out of view pans as little as needed", () => {
    // 25 weeks back from the latest: it becomes the leftmost week
    const w = weekWindow(range, week(47 - 25), 0, 18);
    expect(w).toEqual({ firstWeek: week(22), count: 18, selected: 0, offset: 8 });
    // moving forward again keeps the window until the week leaves it on the right
    expect(weekWindow(range, week(30), w.offset, 18)).toMatchObject({ firstWeek: week(22), selected: 8, offset: 8 });
    expect(weekWindow(range, week(47), w.offset, 18)).toMatchObject({ firstWeek: week(30), selected: 17, offset: 0 });
  });

  test("a range narrower than the capacity shows every week", () => {
    const short = { first: 1000, last: 1000 + 4 * 7 };
    expect(weekWindow(short, 1000, 3, 18)).toEqual({ firstWeek: 1000, count: 5, selected: 0, offset: 0 });
  });

  test("resets: a non-date sort returns the chart to the right end, a date sort keeps it", () => {
    const panned = { ...INITIAL_FEED_STATE, chartOffset: 12 };
    expect(withSort(panned, { column: "distance", dir: "desc" }, 7)).toMatchObject({ chartOffset: 0, selectedId: 7 });
    expect(withSort(panned, { column: "date", dir: "asc" }, 7).chartOffset).toBe(12);
  });
});
