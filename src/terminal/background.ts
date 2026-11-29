import type { Env } from "../paths.js";

export interface Rgb {
  r: number;
  g: number;
  b: number;
}

/** Used when the terminal won't say what its background is. */
export const FALLBACK_DARK: Rgb = { r: 0x1e, g: 0x1e, b: 0x1e };
export const FALLBACK_LIGHT: Rgb = { r: 0xfa, g: 0xfa, b: 0xfa };

/**
 * Parse an OSC 11 reply such as `ESC ] 11 ; rgb:1e1e/1e1e/1e1e BEL`.
 * Channels may have 1–4 hex digits; each is scaled to 0–255.
 */
export function parseOsc11(reply: string): Rgb | undefined {
  const m = /\]11;rgba?:([0-9a-f]{1,4})\/([0-9a-f]{1,4})\/([0-9a-f]{1,4})/i.exec(reply);
  if (!m) return undefined;
  const ch = (hex: string) => Math.round((parseInt(hex, 16) / (16 ** hex.length - 1)) * 255);
  return { r: ch(m[1]!), g: ch(m[2]!), b: ch(m[3]!) };
}

/** Relative luminance (0 black – 1 white), sRGB. */
export function luminance({ r, g, b }: Rgb): number {
  const lin = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

const hex = ({ r, g, b }: Rgb) => "#" + [r, g, b].map((c) => Math.round(c).toString(16).padStart(2, "0")).join("");

/**
 * A subtle variation of the background for the selected row: a little lighter
 * on dark backgrounds, a little darker on light ones.
 */
export function highlightFor(bg: Rgb): string {
  const dark = luminance(bg) < 0.4;
  const target = dark ? 255 : 0;
  const amount = dark ? 0.1 : 0.07;
  const mix = (c: number) => c + (target - c) * amount;
  return hex({ r: mix(bg.r), g: mix(bg.g), b: mix(bg.b) });
}

/** Best guess without asking the terminal: `COLORFGBG` ("15;0" = light on dark). */
export function guessBackground(env: Env): Rgb {
  const bg = Number(env.COLORFGBG?.split(";").at(-1));
  if (Number.isInteger(bg) && (bg === 7 || bg === 15)) return FALLBACK_LIGHT;
  return FALLBACK_DARK;
}

interface TtyIn {
  isTTY?: boolean;
  isRaw?: boolean;
  setRawMode?(mode: boolean): unknown;
  on(event: "data", fn: (chunk: Buffer | string) => void): unknown;
  off(event: "data", fn: (chunk: Buffer | string) => void): unknown;
  resume(): unknown;
  pause(): unknown;
}

interface TtyOut {
  isTTY?: boolean;
  write(s: string): unknown;
}

/**
 * Ask the terminal for its background colour (OSC 11). Resolves undefined if
 * either side isn't a TTY or no reply arrives within `timeoutMs`.
 */
export function queryBackground(stdin: TtyIn, stdout: TtyOut, timeoutMs = 200): Promise<Rgb | undefined> {
  const setRawMode = stdin.setRawMode?.bind(stdin);
  if (!stdin.isTTY || !stdout.isTTY || !setRawMode) return Promise.resolve(undefined);
  return new Promise((resolve) => {
    const wasRaw = stdin.isRaw ?? false;
    let buf = "";
    const done = (rgb: Rgb | undefined) => {
      clearTimeout(timer);
      stdin.off("data", onData);
      setRawMode(wasRaw);
      stdin.pause();
      resolve(rgb);
    };
    const onData = (chunk: Buffer | string) => {
      buf += chunk.toString();
      const rgb = parseOsc11(buf);
      if (rgb) done(rgb);
    };
    const timer = setTimeout(() => done(undefined), timeoutMs);
    setRawMode(true);
    stdin.on("data", onData);
    stdin.resume();
    stdout.write("\u001b]11;?\u001b\\");
  });
}
