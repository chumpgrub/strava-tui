import { render } from "ink-testing-library";
import { describe, expect, test, vi } from "vitest";
import { App } from "../src/app.js";
import { fitnessLayout } from "../src/screens/Fitness/Fitness.js";
import type { SummaryActivity } from "../src/api/types.js";
import { KEY_BACKFILL_COMPLETE } from "../src/sync/engine.js";
import { streams } from "./helpers/detail.js";
import { activity, athlete } from "./helpers/fixtures.js";
import { fakeStrava, history } from "./helpers/fakeStrava.js";
import { HR_ZONES, INDOOR, OUTDOOR } from "./helpers/rides.js";
import { signedInTokens, testServices, tmpHome } from "./helpers/services.js";

const KEY = { enter: "\r", esc: "\u001B", down: "\u001B[B", left: "\u001B[D", right: "\u001B[C" };
const tick = (ms = 30) => new Promise((r) => setTimeout(r, ms));
type Ui = ReturnType<typeof render>;
const frame = (ui: Ui) => ui.lastFrame() ?? "";

async function press(ui: Ui, ...keys: string[]) {
  for (const k of keys) {
    ui.stdin.write(k);
    await tick(k === KEY.esc ? 120 : 20);
  }
}

function sized(ui: Ui, rows: number, columns = 100) {
  Object.defineProperty(ui.stdout, "rows", { value: rows, configurable: true });
  Object.defineProperty(ui.stdout, "columns", { value: columns, configurable: true });
  ui.stdout.emit("resize");
}

const offline = (() => Promise.reject(new TypeError("fetch failed"))) as unknown as typeof globalThis.fetch;

/** Hilly Loop (HR) and Zwift Climb (power) on Fri 20 Nov; Commute (no streams, estimated) on Wed 25 Nov. */
const commute = activity({
  id: 3,
  name: "Commute",
  start_date: "2026-11-25T08:00:00Z",
  start_date_local: "2026-11-25T08:00:00Z",
  moving_time: 7200,
  average_heartrate: 150,
});
const zwift = { ...INDOOR.summary, start_date: "2026-11-20T18:00:00Z", start_date_local: "2026-11-20T18:00:00Z" };

function setup(opts: { rides?: SummaryActivity[]; streams?: boolean; zones?: boolean; config?: string; fetch?: typeof globalThis.fetch } = {}) {
  const rides = opts.rides ?? [OUTDOOR.summary, zwift, commute];
  const s = testServices(tmpHome({ tokens: signedInTokens(), config: opts.config }), { fetch: opts.fetch ?? offline });
  s.repo.saveAthlete(athlete({ ftp: 250 }));
  s.repo.upsertActivities(rides);
  s.repo.setSyncState(KEY_BACKFILL_COMPLETE, "1");
  if (opts.zones !== false) s.repo.saveZones(HR_ZONES);
  if (opts.streams !== false) {
    if (rides.some((r) => r.id === 1)) s.repo.saveStreams(1, OUTDOOR.streams);
    if (rides.some((r) => r.id === 2)) s.repo.saveStreams(2, INDOOR.streams);
  }
  return s;
}

async function openFitness(ui: Ui) {
  await tick(50);
  await press(ui, "F");
  await vi.waitFor(() => expect(frame(ui)).toContain("estimates, computed locally"));
}

/** Press `h` until the readout shows `date` (e.g. "20 Nov 2026"). */
async function cursorTo(ui: Ui, date: string) {
  for (let i = 0; i < 60 && !readout(ui).includes(date); i++) await press(ui, "h");
  expect(readout(ui)).toContain(date);
}
const readout = (ui: Ui) => frame(ui).split("\n").find((l) => l.includes("▸")) ?? "";

const cardsLine = (ui: Ui) => frame(ui).split("\n").find((l) => l.includes("Fatigue") && l.includes("Ramp")) ?? "";

describe("fitness screen: opening", () => {
  test("F opens it; Esc returns to the feed with the same selection", async () => {
    const s = setup({ rides: history(30) });
    const ui = render(<App services={s} />);
    await tick(50);
    await press(ui, ...Array(14).fill(KEY.down));
    const before = frame(ui);
    expect(before.split("\n").find((l) => l.includes("›"))).toContain("Activity 15 ");
    await press(ui, "F");
    await vi.waitFor(() => expect(frame(ui)).toContain("estimates, computed locally"));
    expect(frame(ui)).toContain("[2 3 months]");
    await press(ui, KEY.esc);
    expect(frame(ui)).toBe(before);
    ui.unmount();
  });

  test("opening sends no requests and works offline", async () => {
    const fetch = vi.fn(offline);
    const s = setup({ fetch: fetch as unknown as typeof globalThis.fetch });
    const ui = render(<App services={s} />);
    await vi.waitFor(() => expect(frame(ui)).toContain("offline"));
    await tick(100);
    const calls = fetch.mock.calls.length;
    await openFitness(ui);
    await tick(400);
    expect(fetch.mock.calls.length).toBe(calls);
    expect(frame(ui)).toContain("Fitness (CTL)");
    expect(frame(ui)).toContain("Daily load");
    ui.unmount();
  });

  test("summary cards and sources line", async () => {
    const s = setup();
    const ui = render(<App services={s} />);
    await openFitness(ui);
    await vi.waitFor(() => expect(cardsLine(ui)).toMatch(/Fitness \d+ \([+−]?\d+ in 7 days\)/));
    expect(cardsLine(ui)).toMatch(/Fatigue \d+/);
    expect(cardsLine(ui)).toMatch(/Form −?\d+ (Fresh|Neutral|Optimal|Overreaching)/);
    expect(cardsLine(ui)).toMatch(/Ramp [+−]?\d+\.\d per week/);
    const f = frame(ui).replace(/\s+/g, " ");
    expect(f).toContain("FTP 250 W (Strava)");
    expect(f).toContain("LTHR 160 bpm (estimated from Strava zones)");
    expect(f).toContain("1 power, 1 HR, 1 estimated (low confidence), 0 no load");
    ui.unmount();
  });

  test("help lists the Fitness keys", async () => {
    const s = setup();
    const ui = render(<App services={s} />);
    await openFitness(ui);
    await press(ui, "?");
    for (const k of ["range: 6 weeks, 3 months, 1 year, all", "move the cursor one column", "move the cursor 10 columns", "first / last day of the range", "weekly / monthly totals", "back to the feed", "sync with Strava now"]) {
      expect(frame(ui)).toContain(k);
    }
    ui.unmount();
  });
});

describe("fitness screen: cursor, range and totals", () => {
  test("readout for a day with two rides", async () => {
    const s = setup();
    const ui = render(<App services={s} />);
    await openFitness(ui);
    await press(ui, "1");
    await cursorTo(ui, "Fri 20 Nov");
    sized(ui, 45, 160);
    await tick(50);
    expect(readout(ui)).toMatch(/CTL \d+ · ATL \d+ · TSB −?\d+ · load 130 · Hilly Loop 66 \(HR\) · Zwift Climb 64 \(power\)/);
    ui.unmount();
  });

  test("an estimated ride is marked as estimated; a rest day says so", async () => {
    const s = setup();
    const ui = render(<App services={s} />);
    await openFitness(ui);
    await press(ui, "1");
    expect(readout(ui)).toContain("Sat 28 Nov");
    expect(readout(ui)).toContain("rest day");
    await cursorTo(ui, "Wed 25 Nov");
    expect(readout(ui)).toContain("Commute 140 (estimated)");
    ui.unmount();
  });

  test("l stops at today; g and G go to the ends", async () => {
    const s = setup();
    const ui = render(<App services={s} />);
    await openFitness(ui);
    await press(ui, "l", KEY.right);
    expect(readout(ui)).toContain("Sat 28 Nov");
    await press(ui, "1", "g");
    expect(readout(ui)).toContain("Sun 18 Oct");
    await press(ui, "G");
    expect(readout(ui)).toContain("Sat 28 Nov");
    ui.unmount();
  });

  test("3 shows 1 year and keeps the cursor and its CTL", async () => {
    const s = setup();
    const ui = render(<App services={s} />);
    await openFitness(ui);
    await cursorTo(ui, "Sun 22 Nov");
    const before = readout(ui);
    expect(before).toMatch(/CTL \d+/);
    await press(ui, "3");
    expect(frame(ui)).toContain("[3 1 year]");
    expect(readout(ui)).toBe(before);
    await press(ui, "1");
    expect(frame(ui)).toContain("[1 6 weeks]");
    expect(readout(ui)).toBe(before);
    ui.unmount();
  });

  test("a cursor outside the new range moves to today", async () => {
    const s = setup();
    const ui = render(<App services={s} />);
    await openFitness(ui);
    await press(ui, "g");
    expect(readout(ui)).not.toContain("28 Nov");
    await press(ui, "1");
    expect(readout(ui)).toContain("Sat 28 Nov");
    ui.unmount();
  });

  test("w switches the totals between weeks and months", async () => {
    const s = setup();
    const ui = render(<App services={s} />);
    sized(ui, 50);
    await openFitness(ui);
    await vi.waitFor(() => expect(frame(ui)).toContain("Week of"));
    expect(frame(ui)).toMatch(/23 Nov\s+1\s+40\.1 km/);
    await press(ui, "w");
    expect(frame(ui)).toContain("Month");
    expect(frame(ui)).not.toContain("Week of");
    const f = frame(ui);
    expect(f).toMatch(/Nov 2026\s+3\s+/);
    expect(f.indexOf("Nov 2026")).toBeLessThan(f.indexOf("Oct 2026"));
    await press(ui, "w");
    expect(frame(ui)).toContain("Week of");
    ui.unmount();
  });
});

describe("fitness screen: missing data and updates", () => {
  test("no rides", async () => {
    const s = setup({ rides: [] });
    const ui = render(<App services={s} />);
    await openFitness(ui);
    expect(frame(ui)).toContain("No rides yet. They appear here after the first sync.");
    ui.unmount();
  });

  test("no loads at all: a note naming what's needed, instead of the charts", async () => {
    const noHr = (id: number) => activity({ id, average_heartrate: undefined, max_heartrate: undefined, start_date: `2026-11-2${id}T08:00:00Z`, start_date_local: `2026-11-2${id}T08:00:00Z` });
    const s = setup({ rides: [noHr(1), noHr(2)], streams: false });
    const ui = render(<App services={s} />);
    await openFitness(ui);
    const f = frame(ui).replace(/\s+/g, " ");
    expect(f).toContain("None of the cached rides has a training load yet");
    for (const w of ["FTP", "lthr", "max_hr", "heart-rate zones on Strava"]) expect(f).toContain(w);
    expect(f).not.toContain("Daily load");
    ui.unmount();
  });

  test("LTHR unknown with power rides: the sources line says how to set it", async () => {
    const s = setup({ zones: false });
    const ui = render(<App services={s} />);
    await openFitness(ui);
    const f = frame(ui).replace(/\s+/g, " ");
    expect(f).toContain("LTHR unknown");
    expect(f).toContain("Heart-rate rides have no load: set lthr or max_hr in config.toml.");
    expect(f).toContain("1 power, 0 HR, 0 estimated (low confidence), 2 no load");
    ui.unmount();
  });

  test("a 24-row terminal drops the totals but keeps the charts", async () => {
    const s = setup();
    const ui = render(<App services={s} />);
    await openFitness(ui);
    expect(frame(ui).split("\n").length).toBeLessThanOrEqual(24);
    expect(frame(ui)).not.toContain("Week of");
    expect(frame(ui)).toContain("Fitness (CTL)");
    expect(frame(ui)).toContain("Daily load");
    ui.unmount();
  });

  test("a tiny terminal says it is too small", async () => {
    const s = setup();
    const ui = render(<App services={s} />);
    sized(ui, 14);
    await openFitness(ui);
    expect(frame(ui)).toContain("The terminal is too small to show the fitness charts.");
    ui.unmount();
  });

  test("backfill progress is shown", async () => {
    const s = setup();
    const ui = render(<App services={s} />);
    await openFitness(ui);
    expect(frame(ui)).toContain("Streams cached for 2 of 3 rides; the rest are being fetched in the background.");
    ui.unmount();
  });

  test("streams cached in the background while open update the readout and cards", async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const rides = [OUTDOOR.summary, zwift, commute];
    const fs = fakeStrava(rides, { zones: HR_ZONES, athlete: athlete({ ftp: 250 }), streams: { 1: OUTDOOR.streams, 2: INDOOR.streams, 3: streams(3600) } });
    const fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      if (String(input).includes("/activities/3/streams")) await gate;
      return fs.fetch(input, init);
    }) as typeof globalThis.fetch;
    const s = setup({ fetch });
    const ui = render(<App services={s} />);
    await openFitness(ui);
    await press(ui, "1");
    await cursorTo(ui, "Wed 25 Nov");
    expect(readout(ui)).toContain("Commute 140 (estimated)");
    const cards = cardsLine(ui);
    release();
    await vi.waitFor(() => expect(readout(ui)).toContain("Commute 55 (HR)"), { timeout: 3000 });
    expect(cardsLine(ui)).not.toBe(cards);
    expect(frame(ui)).not.toContain("Streams cached for");
    ui.unmount();
  });
});

describe("fitnessLayout", () => {
  // fixed rows: 6; fitness 1 + 4, load 1 + 3, form 1 + 3, totals spacer + header + 2
  test("everything fits: charts grow a little, the totals take the rest", () => {
    const l = fitnessLayout(60, 6);
    expect(l).toMatchObject({ fitness: 8, form: 5, load: 5, tooSmall: false });
    expect(l.totals).toBe(60 - 6 - (1 + 8) - (1 + 5) - (1 + 5));
  });

  test("the totals are dropped first", () => {
    expect(fitnessLayout(6 + 13 + 3, 6)).toMatchObject({ fitness: 7, form: 3, load: 3, totals: 0 });
    expect(fitnessLayout(6 + 13 + 4, 6)).toMatchObject({ fitness: 4, form: 3, load: 3, totals: 4 });
  });

  test("then the form chart", () => {
    expect(fitnessLayout(6 + 12, 6)).toMatchObject({ fitness: 7, form: 0, load: 3, totals: 0, tooSmall: false });
    expect(fitnessLayout(6 + 9, 6)).toMatchObject({ fitness: 4, form: 0, load: 3, totals: 0, tooSmall: false });
  });

  test("too small for the fitness and load charts", () => {
    expect(fitnessLayout(6 + 8, 6).tooSmall).toBe(true);
  });
});
