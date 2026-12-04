import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import polyline from "@mapbox/polyline";
import { render } from "ink-testing-library";
import stringWidth from "string-width";
import { describe, expect, test, vi } from "vitest";
import { App } from "../src/app.js";
import type { SummaryActivity } from "../src/api/types.js";
import { KEY_BACKFILL_COMPLETE } from "../src/sync/engine.js";
import { athlete } from "./helpers/fixtures.js";
import { fakeStrava } from "./helpers/fakeStrava.js";
import { effort } from "./helpers/detail.js";
import { HR_ZONES, INDOOR, OUTDOOR } from "./helpers/rides.js";
import { signedInTokens, testServices, tmpHome } from "./helpers/services.js";
import { tmpDir } from "./helpers/tmp.js";

const KEY = { enter: "\r", esc: "\u001B", tab: "\t", shiftTab: "\u001B[Z", down: "\u001B[B" };
const tick = (ms = 30) => new Promise((r) => setTimeout(r, ms));

async function press(ui: ReturnType<typeof render>, ...keys: string[]) {
  for (const k of keys) {
    ui.stdin.write(k);
    await tick(k === KEY.esc ? 120 : 20);
  }
}

type Fixture = typeof OUTDOOR;

/** Services with both rides in the summary cache; `cached` rides also have detail and streams. */
function setup(opts: { cached?: Fixture[]; fetch?: typeof globalThis.fetch; config?: string; ftp?: number | null; outdoor?: SummaryActivity } = {}) {
  const rides: SummaryActivity[] = [opts.outdoor ?? OUTDOOR.summary, INDOOR.summary];
  const fs = fakeStrava(rides, { zones: HR_ZONES, athlete: athlete({ ftp: opts.ftp === undefined ? 250 : opts.ftp, bikes: [{ id: "b123", name: "Tarmac" }] }) });
  const s = testServices(tmpHome({ tokens: signedInTokens(), config: opts.config }), { fetch: opts.fetch ?? fs.fetch });
  s.repo.saveAthlete(athlete({ ftp: opts.ftp === undefined ? 250 : opts.ftp, bikes: [{ id: "b123", name: "Tarmac" }] }));
  s.repo.upsertActivities(rides);
  s.repo.setSyncState(KEY_BACKFILL_COMPLETE, "1");
  s.repo.saveZones(HR_ZONES);
  for (const f of opts.cached ?? []) {
    s.repo.saveActivityDetail(f.summary.id, f.detail);
    s.repo.saveStreams(f.summary.id, f.streams);
  }
  return { s, fs };
}

/** Open the ride at `index` in the feed (0 = Hilly Loop, 1 = Zwift Climb). */
async function openRide(ui: ReturnType<typeof render>, index = 0) {
  await tick(50);
  await press(ui, ...Array(index).fill(KEY.down), KEY.enter);
}

const frame = (ui: ReturnType<typeof render>) => ui.lastFrame() ?? "";

function sized(ui: ReturnType<typeof render>, columns: number, rows: number) {
  Object.defineProperty(ui.stdout, "columns", { value: columns, configurable: true });
  Object.defineProperty(ui.stdout, "rows", { value: rows, configurable: true });
  ui.stdout.emit("resize");
}

/** The value printed above a tile's label. */
function tileValue(f: string, label: string): string | undefined {
  const ls = f.split("\n");
  for (let i = 1; i < ls.length; i++) {
    const col = ls[i]!.search(new RegExp(`(?<=\\s)${label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?=\\s)`));
    if (col < 0) continue;
    const above = ls[i - 1]!;
    const value = above.slice(col).split(/\s{2,}|│/)[0]?.trim();
    if (value) return value;
  }
  return undefined;
}

describe("ride detail: navigation", () => {
  test("header renders from the summary before detail arrives; device appears after", async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const base = fakeStrava([OUTDOOR.summary, INDOOR.summary], { zones: HR_ZONES, details: { 1: OUTDOOR.detail } });
    const fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      if (String(input).includes("/activities/")) await gate;
      return base.fetch(input, init);
    }) as typeof globalThis.fetch;
    const { s } = setup({ fetch });
    const ui = render(<App services={s} />);
    await openRide(ui);
    expect(frame(ui)).toContain("Hilly Loop");
    expect(frame(ui)).toContain("Fri 20 Nov 07:00 · road (Ride) · Tarmac");
    expect(frame(ui)).not.toContain("Garmin");
    expect(frame(ui)).toContain("25.20 km");
    await press(ui, "4");
    expect(frame(ui)).toContain("Loading ride detail");
    release();
    await vi.waitFor(() => expect(frame(ui)).toContain("Garmin Edge 840"));
    await vi.waitFor(() => expect(frame(ui)).toContain("Col de Test"));
    ui.unmount();
  });

  test("number keys, Tab and Shift+Tab switch tabs, wrapping around", async () => {
    const { s } = setup({ cached: [OUTDOOR, INDOOR] });
    const ui = render(<App services={s} />);
    await openRide(ui);
    expect(frame(ui)).toContain("[1 Overview]");
    await press(ui, "4");
    expect(frame(ui)).toContain("[4 Segments]");
    await press(ui, "6", KEY.tab);
    expect(frame(ui)).toContain("[1 Overview]");
    await press(ui, KEY.shiftTab);
    expect(frame(ui)).toContain("[6 Laps]");
    await press(ui, "2");
    expect(frame(ui)).toContain("[2 Map]");
    expect(frame(ui)).toContain("no GPS route");
    await press(ui, "3");
    expect(frame(ui)).toContain("[3 Charts]");
    expect(frame(ui)).not.toContain("no GPS route");
    ui.unmount();
  });

  test("help on the ride screen lists ride keys", async () => {
    const { s } = setup({ cached: [OUTDOOR] });
    const ui = render(<App services={s} />);
    await openRide(ui);
    await press(ui, "?");
    expect(frame(ui)).toContain("switch tab");
    expect(frame(ui)).toContain("laps / splits");
    expect(frame(ui)).toContain("move the cursor (Charts, Map)");
    expect(frame(ui)).toContain("pan south / north");
    expect(frame(ui)).toContain("zoom in / out");
    expect(frame(ui)).toContain("reset the map view");
    expect(frame(ui)).toContain("cycle the route colour");
    expect(frame(ui)).toContain("charts against distance / time");
    expect(frame(ui)).toContain("sync with Strava now");
    ui.unmount();
  });

  test("Esc from a tab returns to the feed as it was; reopening starts on Overview", async () => {
    const { s } = setup({ cached: [OUTDOOR, INDOOR] });
    const ui = render(<App services={s} />);
    await tick(50);
    await press(ui, KEY.down);
    const before = frame(ui);
    await press(ui, KEY.enter, "5");
    expect(frame(ui)).toContain("[5 Zones]");
    await press(ui, KEY.esc);
    expect(frame(ui)).toBe(before);
    await press(ui, KEY.enter);
    expect(frame(ui)).toContain("[1 Overview]");
    ui.unmount();
  });

  test("o opens the ride on strava.com; r refetches it", async () => {
    const { s, fs } = setup({ cached: [OUTDOOR] });
    const open = vi.fn();
    s.openBrowser = open;
    const ui = render(<App services={s} />);
    await openRide(ui);
    await press(ui, "o");
    expect(open).toHaveBeenCalledWith("https://www.strava.com/activities/1");
    const n = fs.state.detailCalls.length;
    await press(ui, "r");
    await vi.waitFor(() => expect(fs.state.detailCalls.slice(n)).toEqual(expect.arrayContaining(["/api/v3/activities/1", "/api/v3/activities/1/streams"])));
    ui.unmount();
  });
});

describe("ride detail: loading and errors", () => {
  test("offline first open: summary stats, and detail tabs say why and that r retries", async () => {
    const offline = (() => Promise.reject(new TypeError("fetch failed"))) as typeof globalThis.fetch;
    const { s } = setup({ fetch: offline });
    const ui = render(<App services={s} />);
    await openRide(ui);
    expect(frame(ui)).toContain("25.20 km");
    for (const tab of ["4", "5", "6"]) {
      await press(ui, tab);
      await vi.waitFor(() => expect(frame(ui)).toContain("Couldn't load the ride detail because you're offline"));
      expect(frame(ui)).toMatch(/Press r\s+to retry/);
    }
    ui.unmount();
  });

  test("rate limited: the reset time is shown", async () => {
    const reset = new Date("2026-11-28T12:15:00Z");
    const fetch = (async (input: string | URL | Request) => {
      if (String(input).includes("/activities/")) return new Response("{}", { status: 429, headers: { "X-ReadRateLimit-Limit": "100,1000", "X-ReadRateLimit-Usage": "100,500" } });
      return new Response("{}", { status: 200 });
    }) as typeof globalThis.fetch;
    const { s } = setup({ fetch });
    const ui = render(<App services={s} />);
    await openRide(ui);
    await press(ui, "4");
    const hhmm = `${String(reset.getHours()).padStart(2, "0")}:${String(reset.getMinutes()).padStart(2, "0")}`;
    await vi.waitFor(() => expect(frame(ui)).toContain(`rate limit is reached until ${hhmm}`));
    ui.unmount();
  });

  test("a ride deleted on Strava is removed and reported", async () => {
    const base = fakeStrava([OUTDOOR.summary, INDOOR.summary], { zones: HR_ZONES });
    // The sync's list request never answers, so no prefetch runs before the ride is opened.
    const fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("/athlete/activities")) return new Promise<Response>(() => undefined);
      if (url.includes("/activities/1")) return new Response("{}", { status: 404 });
      return base.fetch(input, init);
    }) as typeof globalThis.fetch;
    const { s } = setup({ fetch });
    const ui = render(<App services={s} />);
    await openRide(ui);
    await vi.waitFor(() => expect(frame(ui)).toContain("deleted on Strava"));
    await press(ui, KEY.esc);
    await vi.waitFor(() => expect(frame(ui)).not.toContain("Hilly Loop"));
    expect(frame(ui)).toContain("Zwift Climb");
    ui.unmount();
  });

  test("cached detail renders offline with no error", async () => {
    const offline = (() => Promise.reject(new TypeError("fetch failed"))) as typeof globalThis.fetch;
    const { s } = setup({ fetch: offline, cached: [OUTDOOR] });
    const ui = render(<App services={s} />);
    await openRide(ui);
    for (const tab of ["1", "4", "5", "6"]) {
      await press(ui, tab);
      expect(frame(ui)).not.toContain("Couldn't load");
      expect(frame(ui)).not.toContain("Loading ride detail");
    }
    ui.unmount();
  });
});

describe("ride detail: tabs", () => {
  test("outdoor overview: tiles, Details with HR, calories and stopped time, notes; no power anywhere", async () => {
    const { s } = setup({ cached: [OUTDOOR] });
    const ui = render(<App services={s} />);
    sized(ui, 100, 40);
    await openRide(ui);
    const f = frame(ui);
    expect(f).toContain("╭─ Ride ");
    expect(tileValue(f, "distance")).toBe("25.20 km");
    expect(tileValue(f, "moving time")).toBe("1:00:00");
    expect(tileValue(f, "elevation")).toBe("512 m");
    expect(tileValue(f, "avg speed")).toBe("26.7 km/h");
    expect(tileValue(f, "relative effort")).toBe("88");
    expect(f).toContain("╭─ Details ");
    expect(f).toMatch(/Elapsed time\s+1:05:00/);
    expect(f).toMatch(/Stopped\s+5:00/);
    expect(f).toMatch(/Avg HR\s+143 bpm/);
    expect(f).toContain("900 kcal");
    expect(f).toContain("╭─ Notes ");
    expect(f).toContain("Windy out there.");
    for (const t of ["Avg power", "NP", "TSS", "IF"]) expect(f).not.toContain(t);
    ui.unmount();
  });

  test("outdoor overview: a zone strip ends Details", async () => {
    const { s } = setup({ cached: [OUTDOOR] });
    const ui = render(<App services={s} />);
    await openRide(ui);
    const ls = frame(ui).split("\n");
    const labels = ls.findIndex((l) => l.includes("Z1 0%"));
    expect(ls[labels]).toContain("Z2 30%  Z3 70%  Z4 0%  Z5 0%");
    expect(ls[labels - 1]).toMatch(/█{20,}/);
    // The strip is the last thing in the frame.
    expect(ls[labels + 1]).toMatch(/╰─+╯/);
    ui.unmount();
  });

  test("no heart rate: muted dashes for HR and no zone strip", async () => {
    const noHr = {
      ...OUTDOOR,
      summary: { ...OUTDOOR.summary, has_heartrate: false, average_heartrate: undefined, max_heartrate: undefined },
      detail: { ...OUTDOOR.detail, has_heartrate: false, average_heartrate: undefined, max_heartrate: undefined },
      streams: { ...OUTDOOR.streams, heartrate: undefined },
    };
    const { s } = setup({ cached: [noHr], outdoor: noHr.summary });
    const ui = render(<App services={s} />);
    await openRide(ui);
    const f = frame(ui);
    expect(f).toMatch(/Avg HR\s+—/);
    expect(f).toMatch(/Max HR\s+—/);
    expect(f).not.toContain("Z1 ");
    ui.unmount();
  });

  test("indoor overview with FTP 250: NP, IF 0.80 and TSS 64 (est.) tiles; power, speed and effort in Details", async () => {
    const { s } = setup({ cached: [OUTDOOR, INDOOR] });
    const ui = render(<App services={s} />);
    await openRide(ui, 1);
    const f = frame(ui);
    expect(f).toContain("Zwift Climb");
    expect(f).toContain("indoor (VirtualRide)");
    expect(f).not.toMatch(/🏠|🚴/);
    expect(tileValue(f, "NP")).toBe("200 W");
    expect(tileValue(f, "IF")).toBe("0.80");
    expect(tileValue(f, "TSS (est.)")).toBe("64");
    expect(f).toMatch(/Avg power\s+200 W/);
    expect(f).toMatch(/Max power\s+\d+ W/);
    expect(f).toMatch(/Avg speed\s+\d/);
    expect(f).toMatch(/Rel\. effort\s+—/);
    expect(f).not.toContain("avg speed");
    ui.unmount();
  });

  test("indoor overview without FTP: NP shown, IF and TSS blank, with a note", async () => {
    const { s } = setup({ cached: [OUTDOOR, INDOOR], ftp: null });
    s.repo.saveAthlete(athlete({ ftp: null }));
    const ui = render(<App services={s} />);
    await openRide(ui, 1);
    const f = frame(ui);
    expect(tileValue(f, "NP")).toBe("200 W");
    expect(tileValue(f, "IF")).toBe("—");
    expect(tileValue(f, "TSS (est.)")).toBe("—");
    expect(f).toContain("No FTP known: set it on Strava or with the `ftp` config key.");
    ui.unmount();
  });

  test("the ftp config key overrides Strava's FTP", async () => {
    const { s } = setup({ cached: [OUTDOOR, INDOOR], config: "ftp = 200\n" });
    const ui = render(<App services={s} />);
    await openRide(ui, 1);
    expect(tileValue(frame(ui), "IF")).toBe("1.00");
    expect(tileValue(frame(ui), "TSS (est.)")).toBe("100");
    ui.unmount();
  });

  test("highlights: badged efforts with times, counted in the title", async () => {
    const { s } = setup({ cached: [OUTDOOR] });
    const ui = render(<App services={s} />);
    sized(ui, 100, 40);
    await openRide(ui);
    const f = frame(ui);
    // A PR and a 3rd-best: only the PR is counted, as on the Segments tab.
    expect(f).toContain("╭─ Highlights · 1 PR · 1 top 10 ");
    const line = (name: string) => f.split("\n").find((l) => l.includes(name)) ?? "";
    expect(line("Col de Test")).toMatch(/PR 🏆 4\s+Col de Test\s+5:00/);
    expect(line("Sprint Lane")).toMatch(/3rd\s+Sprint Lane\s+5:00/);
    // No badge, no highlight.
    expect(f).not.toContain("Café Drag");
    await press(ui, "4");
    expect(frame(ui)).toContain("╭─ Segments · 3 · 1 PR ");
    ui.unmount();
  });

  test("highlights: overflow says how many more are on the Segments tab", async () => {
    const many = {
      ...OUTDOOR,
      detail: { ...OUTDOOR.detail, description: "", segment_efforts: Array.from({ length: 8 }, (_, i) => effort({ id: 100 + i, name: `Climb ${i + 1}`, pr_rank: 1 })) },
    };
    const { s } = setup({ cached: [many] });
    const ui = render(<App services={s} />);
    // Left 10 + elevation 7 leaves 5 rows: 3 inside the Highlights frame.
    sized(ui, 100, 10 + 22); // 10 of chrome: from 30 rows, a blank line sits above the tab bar.
    await openRide(ui);
    const f = frame(ui);
    expect(f).toContain("Highlights · 8 PRs");
    expect(f).toContain("Climb 2");
    expect(f).not.toContain("Climb 3");
    expect(f).toContain("6 more on the Segments tab");
    ui.unmount();
  });

  test("elevation: framed profile titled with the gain and the altitude range", async () => {
    const { s } = setup({ cached: [OUTDOOR] });
    const ui = render(<App services={s} />);
    await openRide(ui);
    const f = frame(ui);
    expect(f).toContain("╭─ Elevation · ↑ 512 m · 90–110 m ");
    expect(f).toContain("110 m ");
    expect(f).toContain(" 90 m ");
    ui.unmount();
  });

  test("trainer ride without altitude: no Elevation frame and no note", async () => {
    const { s } = setup({ cached: [OUTDOOR, INDOOR] });
    const ui = render(<App services={s} />);
    await openRide(ui, 1);
    expect(frame(ui)).not.toContain("Elevation");
    ui.unmount();
  });

  test("short terminal: notes go, then highlights, then the profile shrinks; Ride and Details stay framed", async () => {
    const { s } = setup({ cached: [OUTDOOR] });
    const ui = render(<App services={s} />);
    sized(ui, 100, 40);
    await openRide(ui);
    const has = (t: string) => frame(ui).includes(t);
    expect(has("╭─ Notes ") && has("╭─ Highlights ") && has("╭─ Elevation ")).toBe(true);
    // Left 10 + elevation 7 + highlights 4 = 21 rows of tab.
    sized(ui, 100, 10 + 21);
    await tick(50);
    expect(has("╭─ Notes ")).toBe(false);
    expect(has("╭─ Highlights ")).toBe(true);
    sized(ui, 100, 9 + 20); // Under 30 rows: no blank line above the tab bar, 9 of chrome.
    await tick(50);
    expect(has("╭─ Highlights ")).toBe(false);
    const profileRows = () => {
      const ls = frame(ui).split("\n");
      const top = ls.findIndex((l) => l.includes("╭─ Elevation "));
      return ls.slice(top + 1).findIndex((l) => l.includes("╰"));
    };
    expect(profileRows()).toBe(5);
    sized(ui, 100, 9 + 15);
    await tick(50);
    expect(profileRows()).toBe(3);
    expect(has("╭─ Ride ") && has("╭─ Details ")).toBe(true);
    ui.unmount();
  });

  test("tab bar set apart: a blank line above it from 30 rows, none at 80×24", async () => {
    const { s } = setup({ cached: [OUTDOOR] });
    const ui = render(<App services={s} />);
    const around = () => {
      const ls = frame(ui).split("\n");
      const bar = ls.findIndex((l) => l.includes("[1 Overview]"));
      return { above: ls[bar - 1]!, twoAbove: ls[bar - 2]!, below: ls[bar + 1]!, next: ls[bar + 2]! };
    };
    sized(ui, 100, 30);
    await openRide(ui);
    let a = around();
    expect(a.above.trim()).toBe("");
    // The date line: date, time · type · bike.
    expect(a.twoAbove).toContain(" · ");
    expect(a.below.trim()).toBe("");
    expect(a.next).toContain("╭─");
    sized(ui, 80, 24);
    await tick(50);
    a = around();
    // Directly under the date line.
    expect(a.above).toContain(" · ");
    expect(a.below.trim()).toBe("");
    expect(frame(ui).split("\n").length).toBeLessThanOrEqual(24);
    ui.unmount();
  });

  test("very short terminal: tiles and Details bare, no frame cut off", async () => {
    const { s } = setup({ cached: [OUTDOOR] });
    const ui = render(<App services={s} />);
    sized(ui, 100, 9 + 8);
    await openRide(ui);
    const f = frame(ui);
    expect(f).not.toMatch(/[╭╰]/);
    expect(f).toContain("25.20 km");
    expect(f).toContain("moving time");
    expect(f).toMatch(/Elapsed time\s+1:05:00/);
    ui.unmount();
  });

  describe("overview height", () => {
    const summary_polyline = polyline.encode(
      Array.from({ length: 40 }, (_, i): [number, number] => [51.5 + 0.05 * Math.sin((Math.PI * i) / 39), -0.4 + (0.3 * i) / 39]),
    );
    const routed = { ...OUTDOOR, summary: { ...OUTDOOR.summary, map: { id: "a1", summary_polyline } } };
    const profileRows = (ui: ReturnType<typeof render>) => {
      const ls = frame(ui).split("\n");
      const top = ls.findIndex((l) => l.includes("╭─ Elevation "));
      return ls.slice(top + 1).findIndex((l) => l.includes("╰"));
    };

    test("120×40: a blank line above the zone strip, and Route as tall as Ride and Details", async () => {
      const { s } = setup({ cached: [routed], outdoor: routed.summary });
      const ui = render(<App services={s} />);
      sized(ui, 120, 40);
      await openRide(ui);
      const ls = frame(ui).split("\n");
      const labels = ls.findIndex((l) => l.includes("Z1 0%"));
      expect(ls[labels - 1]).toMatch(/█{20,}/);
      // Stats, one blank line inside the frame, then the strip.
      expect(ls[labels - 2]!.slice(0, 1 + 77)).toMatch(/^ │ +│$/);
      expect(ls[labels - 3]).toMatch(/Avg HR/);
      // Route's top is level with Ride's, and its bottom with Details'.
      const top = ls.findIndex((l) => l.includes("╭─ Ride"));
      expect(ls[top]).toContain("╭─ Route");
      expect(ls[labels + 1]).toMatch(/^ ╰─+╯ ╰─+╯$/);
      ui.unmount();
    });

    test("80×24: the zone strip sits under the stats, and the profile keeps 3 rows", async () => {
      const { s } = setup({ cached: [routed], outdoor: routed.summary });
      const ui = render(<App services={s} />);
      sized(ui, 80, 24);
      await openRide(ui);
      const ls = frame(ui).split("\n");
      const labels = ls.findIndex((l) => l.includes("Z1 0%"));
      expect(ls[labels - 1]).toMatch(/█{20,}/);
      expect(ls[labels - 2]).toMatch(/Avg HR/);
      expect(profileRows(ui)).toBe(3);
      ui.unmount();
    });

    test("rows to spare grow the profile; Highlights and Notes stay whole below it", async () => {
      const { s } = setup({ cached: [routed], outdoor: routed.summary });
      const ui = render(<App services={s} />);
      // Left 11 + elevation 7 + highlights 4 + notes 3 = 25 rows of tab; 3 more grow the profile to 8.
      sized(ui, 120, 10 + 28);
      await openRide(ui);
      expect(profileRows(ui)).toBe(8);
      const f = frame(ui);
      expect(f.indexOf("╭─ Elevation ")).toBeLessThan(f.indexOf("╭─ Highlights "));
      expect(f).toContain("Col de Test");
      expect(f).toContain("Sprint Lane");
      expect(f).toContain("Windy out there.");
      expect(f).not.toContain("…");
      ui.unmount();
    });
  });

  test("segments: badges, counts, scrolling selection; outdoor has no power column", async () => {
    const { s } = setup({ cached: [OUTDOOR] });
    const ui = render(<App services={s} />);
    await openRide(ui);
    await press(ui, "4");
    const f = frame(ui);
    expect(f).toContain("╭─ Segments · 3 · 1 PR ");
    const line = (name: string) => frame(ui).split("\n").find((l) => l.includes(name)) ?? "";
    expect(line("Col de Test")).toMatch(/PR 🏆 4/);
    expect(line("Sprint Lane")).toContain("3rd");
    expect(line("Café Drag")).not.toMatch(/PR|2nd|3rd|🏆/);
    expect(f).not.toContain("Power");
    expect(line("Col de Test")).toContain("›");
    await press(ui, "j", "j", "j");
    expect(line("Café Drag")).toContain("›");
    await press(ui, "g");
    expect(line("Col de Test")).toContain("›");
    ui.unmount();
  });

  test("segments: indoor ride without efforts", async () => {
    const { s } = setup({ cached: [OUTDOOR, INDOOR] });
    const ui = render(<App services={s} />);
    await openRide(ui, 1);
    await press(ui, "4");
    expect(frame(ui)).toContain("This ride has no segments.");
    ui.unmount();
  });

  test("segments: a narrow terminal drops columns and truncates names", async () => {
    const { s } = setup({ cached: [OUTDOOR] });
    const ui = render(<App services={s} />);
    Object.defineProperty(ui.stdout, "columns", { value: 50, configurable: true });
    ui.stdout.emit("resize");
    await openRide(ui);
    await press(ui, "4");
    const f = frame(ui);
    expect(f).not.toContain("Grade");
    for (const l of f.split("\n")) expect(stringWidth(l)).toBeLessThanOrEqual(50);
    expect(f).toContain("Col de Te");
    ui.unmount();
  });

  test("zones: HR zone rows with range, time and share; outdoor has no power section", async () => {
    const { s } = setup({ cached: [OUTDOOR] });
    const ui = render(<App services={s} />);
    await openRide(ui);
    await press(ui, "5");
    const f = frame(ui);
    const z2 = f.split("\n").find((l) => l.includes("Z2")) ?? "";
    expect(z2).toContain("120–145");
    expect(z2).toContain("18:00");
    expect(z2).toContain("30%");
    expect(z2).toContain("█");
    expect(f).toContain("175+");
    expect(f).not.toContain("Power zones");
    ui.unmount();
  });

  test("zones: indoor shows HR then power zones", async () => {
    const { s } = setup({ cached: [OUTDOOR, INDOOR] });
    const ui = render(<App services={s} />);
    await openRide(ui, 1);
    await press(ui, "5");
    const f = frame(ui);
    expect(f.indexOf("Heart-rate zones")).toBeLessThan(f.indexOf("Power zones"));
    expect(f).toContain("Z7");
    ui.unmount();
  });

  test("zones: side by side frames at 120 columns, stacked at 80", async () => {
    const { s } = setup({ cached: [OUTDOOR, INDOOR] });
    const ui = render(<App services={s} />);
    sized(ui, 120, 40);
    await openRide(ui, 1);
    await press(ui, "5");
    const wide = frame(ui).split("\n").find((l) => l.includes("╭─ Heart-rate zones (bpm)")) ?? "";
    // Two frames, each (118 − 1) / 2 = 58 wide, one column apart.
    expect(wide).toMatch(/^ ╭─ Heart-rate zones \(bpm\) ─+╮ ╭─ Power zones \(W\) ─+╮$/);
    expect(stringWidth(wide)).toBe(1 + 58 + 1 + 58);
    sized(ui, 80, 40);
    await tick(50);
    const ls = frame(ui).split("\n");
    const hr = ls.findIndex((l) => l.includes("╭─ Heart-rate zones (bpm)"));
    const power = ls.findIndex((l) => l.includes("╭─ Power zones (W)"));
    expect(ls[hr]).not.toContain("Power");
    expect(power).toBeGreaterThan(hr + 5);
    ui.unmount();
  });

  test("zones: an indoor ride at 80×24 has unframed sections, keeping the header on screen", async () => {
    const { s } = setup({ cached: [OUTDOOR, INDOOR] });
    const ui = render(<App services={s} />);
    sized(ui, 80, 24);
    await openRide(ui, 1);
    await press(ui, "5");
    const ls = frame(ui).split("\n");
    expect(ls.length).toBeLessThanOrEqual(24);
    expect(frame(ui)).toContain("Zwift Climb");
    expect(frame(ui)).not.toContain("╭─");
    const hr = ls.findIndex((l) => l.trim() === "Heart-rate zones (bpm)");
    const power = ls.findIndex((l) => l.trim() === "Power zones (W)");
    // Title, 5 zones, a blank line, then the power section.
    expect(power - hr).toBe(7);
    expect(ls[power - 1]!.trim()).toBe("");
    expect(frame(ui)).toContain("Z7");
    // Tall enough, the frames come back.
    sized(ui, 80, 40);
    await tick(50);
    expect(frame(ui)).toContain("╭─ Power zones (W) ");
    ui.unmount();
  });

  test("zones: notes when there's no HR data or no zones", async () => {
    const noHr = { ...OUTDOOR, streams: { ...OUTDOOR.streams, heartrate: undefined } };
    const { s } = setup({ cached: [noHr] });
    const ui = render(<App services={s} />);
    await openRide(ui);
    await press(ui, "5");
    expect(frame(ui)).toContain("No heart-rate data for this ride.");
    ui.unmount();

    const t2 = setup({ cached: [OUTDOOR] });
    t2.fs.state.zones = {};
    t2.s.repo.saveZones({});
    const ui2 = render(<App services={t2.s} />);
    await openRide(ui2);
    await press(ui2, "5");
    expect(frame(ui2)).toContain("No heart-rate zones set on Strava.");
    ui2.unmount();
  });

  test("laps, then s toggles to km splits and back", async () => {
    const { s } = setup({ cached: [OUTDOOR] });
    const ui = render(<App services={s} />);
    await openRide(ui);
    await press(ui, "6");
    expect(frame(ui)).toContain("╭─ Laps · 2 · s splits ");
    expect(frame(ui)).toContain("12.0 km");
    expect(frame(ui)).toContain("13.2 km");
    await press(ui, "s");
    expect(frame(ui)).toMatch(/╭─ Splits \(km\) · \d+ · s laps /);
    expect(frame(ui)).toContain("1.0 km");
    await press(ui, "s");
    expect(frame(ui)).not.toContain("Splits (km)");
    ui.unmount();
  });

  test("imperial splits are per mile", async () => {
    const { s } = setup({ cached: [OUTDOOR], config: 'units = "imperial"\n' });
    const ui = render(<App services={s} />);
    await openRide(ui);
    await press(ui, "6", "s");
    expect(frame(ui)).toContain("Splits (mi)");
    expect(frame(ui)).toContain("1.0 mi");
    ui.unmount();
  });

  test("no distance stream: the splits view says so", async () => {
    const noDist = { ...INDOOR, streams: { time: INDOOR.streams.time, watts: INDOOR.streams.watts } };
    const { s } = setup({ cached: [OUTDOOR, noDist] });
    const ui = render(<App services={s} />);
    await openRide(ui, 1);
    await press(ui, "6", "s");
    expect(frame(ui)).toContain("No splits are available");
    ui.unmount();
  });
});

describe("ride detail: GPX export", () => {
  // Hilly Loop with a GPS track: a line heading north from London.
  const TRACKED: Fixture = {
    ...OUTDOOR,
    streams: { ...OUTDOOR.streams, latlng: Array.from({ length: 3600 }, (_, i): [number, number] => [51.5 + i * 1e-5, -0.12]) },
  };

  test("e writes ~/Downloads/<date>-<slug>-<id>.gpx and shows the path; offline export sends no request", async () => {
    let requests = 0;
    const offline = (() => {
      requests++;
      return Promise.reject(new TypeError("fetch failed"));
    }) as typeof globalThis.fetch;
    const { s } = setup({ cached: [TRACKED], fetch: offline });
    const ui = render(<App services={s} />);
    await openRide(ui);
    await tick(50);
    const before = requests;
    await press(ui, "e");
    expect(frame(ui)).toContain("Saved GPX to ~/Downloads/2026-11-20-hilly-loop-1.gpx");
    const file = path.join(s.home, "Downloads", "2026-11-20-hilly-loop-1.gpx");
    expect(existsSync(file)).toBe(true);
    expect(readFileSync(file, "utf8")).toContain("<name>Hilly Loop</name>");
    expect(requests).toBe(before);
    ui.unmount();
  });

  test("3 after an export shows Charts and clears the message", async () => {
    const { s } = setup({ cached: [TRACKED] });
    const ui = render(<App services={s} />);
    await openRide(ui);
    await press(ui, "e");
    expect(frame(ui)).toContain("Saved GPX");
    await press(ui, "3");
    expect(frame(ui)).toContain("[3 Charts]");
    expect(frame(ui)).not.toContain("Saved GPX");
    ui.unmount();
  });

  test("while the streams are still loading nothing is written", async () => {
    const gate = new Promise<void>(() => undefined);
    const base = fakeStrava([OUTDOOR.summary, INDOOR.summary], { zones: HR_ZONES });
    const fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      if (String(input).includes("/activities/")) await gate;
      return base.fetch(input, init);
    }) as typeof globalThis.fetch;
    const { s } = setup({ fetch });
    const ui = render(<App services={s} />);
    await openRide(ui);
    await press(ui, "e");
    expect(frame(ui)).toContain("the streams are still loading");
    expect(existsSync(path.join(s.home, "Downloads"))).toBe(false);
    ui.unmount();
  });

  test("an indoor ride without latlng has no GPS track", async () => {
    const { s } = setup({ cached: [OUTDOOR, INDOOR] });
    const ui = render(<App services={s} />);
    await openRide(ui, 1);
    await press(ui, "e");
    expect(frame(ui)).toContain("This ride has no GPS track to export.");
    expect(existsSync(path.join(s.home, "Downloads"))).toBe(false);
    ui.unmount();
  });

  test("an unwritable export directory shows the directory and the reason", async () => {
    const root = tmpDir();
    const blocker = path.join(root, "file");
    writeFileSync(blocker, "x");
    const dir = path.join(blocker, "gpx");
    const { s } = setup({ cached: [TRACKED], config: `[export]\ndirectory = "${dir}"\n` });
    const ui = render(<App services={s} />);
    await openRide(ui);
    await press(ui, "e");
    expect(frame(ui)).toContain(`Couldn't export to ${dir}: `);
    expect(frame(ui)).toMatch(/ENOTDIR|EEXIST|not a directory/);
    expect(readdirSync(root)).toEqual(["file"]);
    ui.unmount();
  });

  test("help lists e", async () => {
    const { s } = setup({ cached: [OUTDOOR] });
    const ui = render(<App services={s} />);
    await openRide(ui);
    await press(ui, "?");
    expect(frame(ui)).toContain("export GPX");
    ui.unmount();
  });
});
