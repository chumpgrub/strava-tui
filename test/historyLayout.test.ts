import { describe, expect, test } from "vitest";
import { historyLayout, panelLayout } from "../src/screens/RideDetail/SegmentHistory.js";

describe("panelLayout", () => {
  test("a third of the width, 24 to 40 columns, with 50 left beside it", () => {
    expect(panelLayout(96, 30)).toMatchObject({ columns: 32, left: 63 });
    expect(panelLayout(76, 30)).toMatchObject({ columns: 25, left: 50 });
    expect(panelLayout(120, 30)).toMatchObject({ columns: 40, left: 79 });
    expect(panelLayout(200, 30)).toMatchObject({ columns: 40, left: 159 });
  });

  test("no panel when fewer than 50 columns would be left", () => {
    expect(panelLayout(75, 30)).toEqual({ columns: 0, left: 75, profileRows: 0, mapRows: 0 });
    expect(panelLayout(68, 30).columns).toBe(0);
  });

  test("the rows below the summary, less each part's border: a quarter (3 to 5) for the profile, the rest for the map", () => {
    // 28 rows below the header and summary, 4 of them borders
    expect(panelLayout(96, 30)).toMatchObject({ profileRows: 5, mapRows: 19 });
    // 14 rows
    expect(panelLayout(96, 16)).toMatchObject({ profileRows: 4, mapRows: 6 });
    // 13 rows: the smallest with both
    expect(panelLayout(96, 15)).toMatchObject({ profileRows: 3, mapRows: 6 });
  });

  test("the profile goes below 13 rows, then the panel below 8", () => {
    expect(panelLayout(96, 14)).toMatchObject({ columns: 32, profileRows: 0, mapRows: 10 });
    expect(panelLayout(96, 10)).toMatchObject({ columns: 32, profileRows: 0, mapRows: 6 });
    expect(panelLayout(96, 9)).toEqual({ columns: 0, left: 96, profileRows: 0, mapRows: 0 });
  });
});

describe("historyLayout", () => {
  // The heights are the history's less the Efforts border (`height − FRAME`).
  test("both blank lines when the chart still gets its full 8 rows", () => {
    expect(historyLayout(28, 3)).toEqual({ chartRows: 8, note: false, tableRows: 14, topGap: true, chartGap: true });
    expect(historyLayout(17, 3)).toEqual({ chartRows: 8, note: false, tableRows: 3, topGap: true, chartGap: true });
  });

  test("the chart's blank line goes first, then the top one, before the chart loses a row", () => {
    expect(historyLayout(16, 3)).toEqual({ chartRows: 8, note: false, tableRows: 3, topGap: true, chartGap: false });
    expect(historyLayout(15, 3)).toEqual({ chartRows: 8, note: false, tableRows: 3, topGap: false, chartGap: false });
    expect(historyLayout(14, 3)).toEqual({ chartRows: 7, note: false, tableRows: 3, topGap: false, chartGap: false });
  });

  test("at 80×24 (history height 15): no blank lines, and the chart's 6 rows as before", () => {
    expect(historyLayout(13, 3)).toEqual({ chartRows: 6, note: false, tableRows: 3, topGap: false, chartGap: false });
  });

  test("too short for the chart: no blank lines, and the table takes the rows", () => {
    expect(historyLayout(9, 3)).toEqual({ chartRows: 0, note: false, tableRows: 6, topGap: false, chartGap: false });
  });

  test("without a chart: never the chart's blank line, and the top one only while the table keeps 3 rows", () => {
    expect(historyLayout(28, 1)).toEqual({ chartRows: 0, note: true, tableRows: 23, topGap: true, chartGap: false });
    expect(historyLayout(8, 1)).toEqual({ chartRows: 0, note: true, tableRows: 3, topGap: true, chartGap: false });
    expect(historyLayout(7, 1)).toEqual({ chartRows: 0, note: true, tableRows: 3, topGap: false, chartGap: false });
    expect(historyLayout(28, 0)).toMatchObject({ topGap: true, chartGap: false });
  });
});
