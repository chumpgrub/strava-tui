import { describe, expect, it } from "vitest";
import { type OverviewInput, overviewLayout } from "../src/screens/RideDetail/overviewLayout.js";

/** An outdoor ride at 120×40: 6 Details stats, a zone strip, a route, a profile, 3 highlights and 4 lines of notes. */
const base = (over: Partial<OverviewInput> = {}): OverviewInput => ({
  width: 118,
  height: 30,
  screenColumns: 120,
  stats: 6,
  zoneStrip: true,
  ftpNote: false,
  route: true,
  profile: true,
  highlights: 3,
  noteLines: () => 4,
  ...over,
});

describe("overviewLayout", () => {
  it("puts the route beside the tiles and Details on a wide screen, as tall as both", () => {
    const l = overviewLayout(base());
    // Left: 118 − 40 − 1 = 77; Details content 73 fits 3 stats a row → 2 rows.
    expect(l.left).toBe(77);
    // Tiles 4 + Details (2 stats + 1 blank + 2 strip + 2 border) = 11.
    expect(l.leftRows).toBe(11);
    expect(l.route).toEqual({ columns: 40, rows: 11 });
    // Elevation 7, highlights 5 and notes 6 leave 1 spare row for the profile.
    expect(l).toMatchObject({ framed: true, stripGap: true, elevationRows: 6, highlightRows: 3, notesRows: 4 });
  });

  it("caps the route at 42 columns", () => {
    expect(overviewLayout(base({ width: 198, screenColumns: 200 })).route?.columns).toBe(42);
  });

  it("leaves the route out on a narrow screen, giving the left column the full width", () => {
    const l = overviewLayout(base({ width: 78, screenColumns: 80 }));
    expect(l.route).toBeNull();
    expect(l.left).toBe(78);
  });

  it("leaves the route out when the ride has none", () => {
    const l = overviewLayout(base({ route: false }));
    expect(l.route).toBeNull();
    expect(l.left).toBe(118);
    // The full-width Details content 114 fits 4 a row → 2 rows, plus the blank line.
    expect(l.leftRows).toBe(11);
  });

  it("leaves the route out when it would have under 4 rows inside", () => {
    // Tiles 4 + Details (1 stat row + 2 border) = 7 → 5 inside: shown; with 0 stats … still 6 rows → 4 inside.
    expect(overviewLayout(base({ stats: 3, zoneStrip: false })).route).not.toBeNull();
    expect(overviewLayout(base({ stats: 0, zoneStrip: false })).route?.rows).toBe(6);
    expect(overviewLayout(base({ stats: 0, zoneStrip: false, height: 5 })).framed).toBe(false);
  });

  it("leaves out regions without content", () => {
    const l = overviewLayout(base({ profile: false, highlights: 0, noteLines: () => 0 }));
    expect(l).toMatchObject({ elevationRows: 0, highlightRows: 0, notesRows: 0 });
  });

  it("measures the notes at the frame's inner width", () => {
    const widths: number[] = [];
    overviewLayout(base({ noteLines: (w) => (widths.push(w), 1) }));
    expect(widths).toEqual([114]);
  });

  describe("as the height shrinks", () => {
    // Without the blank line: left 10, elevation 7, highlights 5 → 22 before the notes.
    const at = (height: number) => overviewLayout(base({ height }));

    it("first gives back the profile's extra rows", () => {
      expect(at(31)).toMatchObject({ stripGap: true, elevationRows: 7, highlightRows: 3, notesRows: 4 });
      expect(at(30)).toMatchObject({ stripGap: true, elevationRows: 6, highlightRows: 3, notesRows: 4 });
      expect(at(29)).toMatchObject({ stripGap: true, elevationRows: 5, highlightRows: 3, notesRows: 4 });
    });

    it("then drops the blank line above the zone strip, keeping the notes whole", () => {
      expect(at(28)).toMatchObject({ stripGap: false, leftRows: 10, elevationRows: 5, notesRows: 4 });
      expect(at(28).route?.rows).toBe(10);
    });

    it("shortens the notes, then drops them", () => {
      expect(at(28).notesRows).toBe(4);
      expect(at(26).notesRows).toBe(2);
      expect(at(25).notesRows).toBe(1);
      expect(at(24).notesRows).toBe(0);
      expect(at(24).highlightRows).toBe(3);
    });

    it("then shortens the highlights to two rows, then drops them", () => {
      expect(at(21).highlightRows).toBe(2);
      expect(at(20).highlightRows).toBe(0);
      expect(at(20).elevationRows).toBe(5);
    });

    it("then shrinks the profile to 3 rows, then drops it", () => {
      expect(at(16).elevationRows).toBe(4);
      expect(at(15).elevationRows).toBe(3);
      expect(at(14).elevationRows).toBe(0);
    });

    it("never shows a later region while an earlier one is cut down", () => {
      // A 4-row profile leaves 5 rows: room for highlights, but they wait for the profile to be whole.
      expect(at(16)).toMatchObject({ elevationRows: 4, highlightRows: 0, notesRows: 0 });
      // No profile at 14 rows leaves 4: still no highlights.
      expect(at(14).highlightRows).toBe(0);
      // Three of four highlights shown (with the "1 more" row): the notes wait.
      expect(overviewLayout(base({ height: 22, highlights: 4 }))).toMatchObject({ highlightRows: 3, notesRows: 0 });
    });

    it("keeps one highlight that fits in a single row", () => {
      expect(overviewLayout(base({ height: 20, highlights: 1 })).highlightRows).toBe(1);
    });

    it("keeps the tiles and Details framed while they fit", () => {
      expect(at(10)).toMatchObject({ framed: true, elevationRows: 0, highlightRows: 0, notesRows: 0 });
    });

    it("draws everything bare when the tiles and Details don't fit framed", () => {
      const l = at(9);
      expect(l.framed).toBe(false);
      expect(l.stripGap).toBe(false);
      // Tiles 2 + Details (2 stat rows at 77 + 2 strip) = 6, and the route matches it.
      expect(l.leftRows).toBe(6);
      expect(l.route).toEqual({ columns: 40, rows: 6 });
      // 3 rows left: a bare 3-row profile.
      expect(l.elevationRows).toBe(3);
    });
  });

  it("counts the FTP note in Details", () => {
    const l = overviewLayout(base({ ftpNote: true, zoneStrip: false, stats: 10 }));
    // Details content 73 → 3 a row → 4 rows, plus the note: tiles 4 + 4 + 1 + 2.
    expect(l.leftRows).toBe(11);
  });

  describe("with rows to spare", () => {
    it("grows the profile into them, keeping Highlights and Notes whole", () => {
      // 3 rows past the 29 that a 5-row profile needs.
      expect(overviewLayout(base({ height: 32 }))).toMatchObject({ elevationRows: 8, highlightRows: 3, notesRows: 4 });
    });

    it("caps the profile at 12 rows", () => {
      // Left 11 + elevation 7 = 18, plus 20 spare.
      const l = overviewLayout(base({ height: 38, highlights: 0, noteLines: () => 0 }));
      expect(l).toMatchObject({ stripGap: true, elevationRows: 12, highlightRows: 0, notesRows: 0 });
    });

    it("doesn't grow the profile while the notes are cut", () => {
      // Notes don't all fit, so no blank line either: 30 − 22 = 8 → 6 note rows.
      const l = overviewLayout(base({ noteLines: () => 10 }));
      expect(l).toMatchObject({ stripGap: false, elevationRows: 5, notesRows: 6 });
    });

    it("grows nothing without a profile", () => {
      const l = overviewLayout(base({ height: 60, profile: false }));
      expect(l).toMatchObject({ elevationRows: 0, highlightRows: 3, notesRows: 4 });
    });
  });

  it("has no blank line without a zone strip", () => {
    expect(overviewLayout(base({ zoneStrip: false, height: 60 })).stripGap).toBe(false);
  });

  it("drops the blank line at 80×24 to keep a 3-row profile", () => {
    // Tab 15: with the blank line the profile wouldn't fit; without it, left 10 + a 3-row profile.
    const l = overviewLayout(base({ width: 78, screenColumns: 80, height: 15 }));
    expect(l).toMatchObject({ stripGap: false, leftRows: 10, elevationRows: 3 });
  });
});
