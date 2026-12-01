import { describe, expect, test } from "vitest";
import { panelLayout } from "../src/screens/RideDetail/SegmentHistory.js";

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
