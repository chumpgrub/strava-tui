import { render } from "ink-testing-library";
import { describe, expect, test, vi } from "vitest";
import { App } from "../src/app.js";
import { athlete } from "./helpers/fixtures.js";
import { fakeFetch, json } from "./helpers/fakeFetch.js";
import { signedInTokens, testServices, tmpHome } from "./helpers/services.js";

const RL = { "X-ReadRateLimit-Limit": "100,1000", "X-ReadRateLimit-Usage": "37,412" };
const tick = () => new Promise((r) => setTimeout(r, 30));

describe("App", () => {
  test("cached athlete shows before the network responds", async () => {
    const home = tmpHome({ tokens: signedInTokens() });
    const pending = fakeFetch(() => new Promise<Response>(() => undefined));
    const s = testServices(home, { fetch: pending });
    s.repo.saveAthlete(athlete());
    const ui = render(<App services={s} />);
    expect(ui.lastFrame()).toContain("Ada Lovelace");
    expect(ui.lastFrame()).toMatch(/No rides cached yet|Syncing your rides/);
    ui.unmount();
  });

  test("first launch: loading, then the fetched name and rate-limit usage", async () => {
    const home = tmpHome({ tokens: signedInTokens() });
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const f = fakeFetch(async () => {
      await gate;
      return json(athlete({ firstname: "Grace", lastname: "Hopper" }), 200, RL);
    });
    const s = testServices(home, { fetch: f });
    const ui = render(<App services={s} />);
    expect(ui.lastFrame()).toContain("Loading athlete");
    release();
    await vi.waitFor(() => expect(ui.lastFrame()).toContain("Grace Hopper"));
    expect(ui.lastFrame()).toContain("15m 37/100");
    expect(ui.lastFrame()).toContain("day 412/1000");
    expect(s.repo.getAthlete(42)?.firstname).toBe("Grace");
    ui.unmount();
  });

  test("offline: cached name plus offline indicator", async () => {
    const home = tmpHome({ tokens: signedInTokens() });
    const f = fakeFetch(() => {
      throw new TypeError("fetch failed");
    });
    const s = testServices(home, { fetch: f });
    s.repo.saveAthlete(athlete());
    const ui = render(<App services={s} />);
    await vi.waitFor(() => expect(ui.lastFrame()).toContain("offline"));
    expect(ui.lastFrame()).toContain("Ada Lovelace");
    ui.unmount();
  });

  test("signed out: instructions and no HTTP requests", async () => {
    const home = tmpHome();
    const f = fakeFetch(() => json({}));
    const ui = render(<App services={testServices(home, { fetch: f })} />);
    await tick();
    expect(ui.lastFrame()).toContain("strava-tui auth");
    expect(f).not.toHaveBeenCalled();
    ui.unmount();
  });

  test("? toggles help, Esc closes it", async () => {
    const home = tmpHome();
    const ui = render(<App services={testServices(home)} />);
    await tick();
    ui.stdin.write("?");
    await vi.waitFor(() => expect(ui.lastFrame()).toContain("toggle this help"));
    ui.stdin.write("?");
    await vi.waitFor(() => expect(ui.lastFrame()).not.toContain("toggle this help"));
    ui.stdin.write("?");
    await vi.waitFor(() => expect(ui.lastFrame()).toContain("toggle this help"));
    ui.stdin.write("\u001b");
    await vi.waitFor(() => expect(ui.lastFrame()).not.toContain("toggle this help"));
    ui.unmount();
  });
});
