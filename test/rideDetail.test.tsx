import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { render } from "ink-testing-library";
import stringWidth from "string-width";
import { describe, expect, test, vi } from "vitest";
import { App } from "../src/app.js";
import type { SummaryActivity } from "../src/api/types.js";
import { KEY_BACKFILL_COMPLETE } from "../src/sync/engine.js";
import { athlete } from "./helpers/fixtures.js";
import { fakeStrava } from "./helpers/fakeStrava.js";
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
function setup(opts: { cached?: Fixture[]; fetch?: typeof globalThis.fetch; config?: string; ftp?: number | null } = {}) {
  const rides: SummaryActivity[] = [OUTDOOR.summary, INDOOR.summary];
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
  test("outdoor overview: HR, calories and description; no power stats", async () => {
    const { s } = setup({ cached: [OUTDOOR] });
    const ui = render(<App services={s} />);
    await openRide(ui);
    const f = frame(ui);
    for (const t of ["Distance", "Moving time", "1:00:00", "Elapsed time", "1:05:00", "143 bpm", "900 kcal", "Rel. effort", "Windy out there."]) {
      expect(f).toContain(t);
    }
    for (const t of ["Avg power", "NP", "TSS", "IF"]) expect(f).not.toContain(t);
    ui.unmount();
  });

  test("indoor overview with FTP 250: power, NP, IF 0.80 and TSS 64 marked as an estimate", async () => {
    const { s } = setup({ cached: [OUTDOOR, INDOOR] });
    const ui = render(<App services={s} />);
    await openRide(ui, 1);
    const f = frame(ui);
    expect(f).toContain("Zwift Climb");
    expect(f).toContain("indoor (VirtualRide)");
    expect(f).not.toMatch(/🏠|🚴/);
    expect(f).toMatch(/NP\s+200 W/);
    expect(f).toMatch(/IF\s+0\.80/);
    expect(f).toMatch(/TSS \(est\.\)\s+64/);
    expect(f).toMatch(/Rel\. effort\s+—/);
    ui.unmount();
  });

  test("indoor overview without FTP: NP shown, IF and TSS blank, with a note", async () => {
    const { s } = setup({ cached: [OUTDOOR, INDOOR], ftp: null });
    s.repo.saveAthlete(athlete({ ftp: null }));
    const ui = render(<App services={s} />);
    await openRide(ui, 1);
    const f = frame(ui);
    expect(f).toMatch(/NP\s+200 W/);
    expect(f).toMatch(/IF\s+—/);
    expect(f).toContain("No FTP known");
    expect(f).toContain("ftp");
    ui.unmount();
  });

  test("the ftp config key overrides Strava's FTP", async () => {
    const { s } = setup({ cached: [OUTDOOR, INDOOR], config: "ftp = 200\n" });
    const ui = render(<App services={s} />);
    await openRide(ui, 1);
    expect(frame(ui)).toMatch(/IF\s+1\.00/);
    expect(frame(ui)).toMatch(/TSS \(est\.\)\s+100/);
    ui.unmount();
  });

  test("segments: badges, counts, scrolling selection; outdoor has no power column", async () => {
    const { s } = setup({ cached: [OUTDOOR] });
    const ui = render(<App services={s} />);
    await openRide(ui);
    await press(ui, "4");
    const f = frame(ui);
    expect(f).toContain("3 segments · 1 PR");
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
    expect(frame(ui)).toContain("Laps");
    expect(frame(ui)).toContain("12.0 km");
    expect(frame(ui)).toContain("13.2 km");
    await press(ui, "s");
    expect(frame(ui)).toContain("Splits (km)");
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
