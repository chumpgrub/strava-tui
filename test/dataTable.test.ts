import { describe, expect, test } from "vitest";
import { type Column, fitColumns } from "../src/components/DataTable.js";
import { MARKER_WIDTH } from "../src/components/Table.js";

const COLS: Column[] = [
  { id: "date", title: "Date", width: 10, align: "left" },
  { id: "name", title: "Name", width: 0, align: "left" },
  { id: "time", title: "Time", width: 6, align: "right" },
  { id: "hr", title: "HR", width: 4, align: "right" },
];

describe("fitColumns", () => {
  test("the columns and the › marker fill the table's width exactly", () => {
    for (const w of [40, 63, 98]) {
      const f = fitColumns(COLS, ["hr"], w);
      expect(MARKER_WIDTH + f.width).toBe(w);
    }
  });

  test("drops columns to leave the flexible one its minimum, counting the marker", () => {
    // 2 marker + 10 + 6 + 4 + 3 gaps = 25, leaving 11 for the name: hr goes.
    const f = fitColumns(COLS, ["hr"], 36);
    expect(f.columns.map((c) => c.id)).toEqual(["date", "name", "time"]);
    expect(MARKER_WIDTH + f.width).toBe(36);
  });

  test("without a flexible column, the table is no wider than it's given", () => {
    const fixed = COLS.filter((c) => c.width > 0);
    expect(MARKER_WIDTH + fitColumns(fixed, [], 20, 0).width).toBeLessThanOrEqual(20);
  });
});
