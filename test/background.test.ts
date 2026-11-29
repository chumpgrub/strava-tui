import { EventEmitter } from "node:events";
import { describe, expect, test } from "vitest";
import {
  FALLBACK_DARK,
  FALLBACK_LIGHT,
  guessBackground,
  highlightFor,
  luminance,
  parseOsc11,
  queryBackground,
} from "../src/terminal/background.js";

const hexToRgb = (h: string) => ({ r: parseInt(h.slice(1, 3), 16), g: parseInt(h.slice(3, 5), 16), b: parseInt(h.slice(5, 7), 16) });

describe("terminal background", () => {
  test("parses OSC 11 replies with 2- and 4-digit channels", () => {
    expect(parseOsc11("\u001b]11;rgb:1e1e/1e1e/2e2e\u0007")).toEqual({ r: 30, g: 30, b: 46 });
    expect(parseOsc11("\u001b]11;rgb:ff/fa/f0\u001b\\")).toEqual({ r: 255, g: 250, b: 240 });
    expect(parseOsc11("garbage")).toBeUndefined();
  });

  test("highlight is a subtle shift: lighter on dark, darker on light", () => {
    const dark = { r: 30, g: 30, b: 46 };
    const onDark = hexToRgb(highlightFor(dark));
    expect(luminance(onDark)).toBeGreaterThan(luminance(dark));
    expect(onDark.r - dark.r).toBeLessThan(30); // subtle, not a different colour
    expect(onDark.b).toBeGreaterThan(onDark.r); // keeps the background's tint

    const light = { r: 250, g: 250, b: 250 };
    const onLight = hexToRgb(highlightFor(light));
    expect(luminance(onLight)).toBeLessThan(luminance(light));
    expect(light.r - onLight.r).toBeLessThan(30);
  });

  test("COLORFGBG guess, defaulting to dark", () => {
    expect(guessBackground({ COLORFGBG: "0;15" })).toBe(FALLBACK_LIGHT);
    expect(guessBackground({ COLORFGBG: "15;0" })).toBe(FALLBACK_DARK);
    expect(guessBackground({})).toBe(FALLBACK_DARK);
  });

  function fakeTty() {
    const stdin = Object.assign(new EventEmitter(), {
      isTTY: true,
      isRaw: false,
      modes: [] as boolean[],
      setRawMode(m: boolean) {
        this.modes.push(m);
        this.isRaw = m;
      },
      resume() {},
      pause() {},
    });
    const written: string[] = [];
    const stdout = { isTTY: true, write: (s: string) => written.push(s) };
    return { stdin, stdout, written };
  }

  test("queries the terminal and restores the input mode", async () => {
    const t = fakeTty();
    const p = queryBackground(t.stdin, t.stdout, 500);
    expect(t.written).toEqual(["\u001b]11;?\u001b\\"]);
    t.stdin.emit("data", Buffer.from("\u001b]11;rgb:2020/"));
    t.stdin.emit("data", Buffer.from("2020/2020\u0007"));
    await expect(p).resolves.toEqual({ r: 32, g: 32, b: 32 });
    expect(t.stdin.modes).toEqual([true, false]);
    expect(t.stdin.listenerCount("data")).toBe(0);
  });

  test("no reply or no TTY gives undefined", async () => {
    const t = fakeTty();
    await expect(queryBackground(t.stdin, t.stdout, 20)).resolves.toBeUndefined();
    expect(t.stdin.listenerCount("data")).toBe(0);
    await expect(queryBackground({ ...t.stdin, isTTY: false } as never, t.stdout)).resolves.toBeUndefined();
  });
});
