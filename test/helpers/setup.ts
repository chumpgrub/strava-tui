import { parseYesNo, type Prompter } from "../../src/prompter.js";
import { athlete } from "./fixtures.js";
import { fakeFetch, json } from "./fakeFetch.js";

export const ALL_SCOPES = "read,activity:read_all,profile:read_all";

/**
 * A Prompter that answers from a script, in order. Every prompt and answer is
 * logged to `transcript` (secret answers as "<hidden>"); running out of answers throws.
 */
export function scriptedPrompter(answers: string[]) {
  const queue = [...answers];
  const transcript: string[] = [];
  const next = (prompt: string, secret = false): string => {
    if (queue.length === 0) throw new Error(`No scripted answer for prompt: ${prompt}`);
    const a = queue.shift()!;
    transcript.push(`${prompt}${secret ? "<hidden>" : a}`);
    return a;
  };
  const prompter: Prompter = {
    ask: async (q, d) => {
      const a = next(q);
      return a.trim() === "" ? (d ?? "") : a;
    },
    askSecret: async (q) => next(q, true),
    confirm: async (q, defaultYes) => {
      const yes = parseYesNo(next(`${q} `), defaultYes);
      if (yes === undefined) throw new Error(`Scripted answer for "${q}" isn't yes or no`);
      return yes;
    },
  };
  return { prompter, transcript, remaining: () => queue.length };
}

/**
 * A browser stand-in: records every URL opened, and approves Strava's
 * authorize page by calling the callback (unless `approve` is false).
 */
export function fakeBrowser(opts: { approve?: boolean; failSettings?: boolean } = {}) {
  const opened: string[] = [];
  const openBrowser = async (url: string) => {
    opened.push(url);
    const u = new URL(url);
    if (u.pathname === "/settings/api" && opts.failSettings) throw new Error("no browser");
    if (u.pathname !== "/oauth/authorize" || opts.approve === false) return;
    const redirect = new URL(u.searchParams.get("redirect_uri")!);
    const cb = new URL(`http://127.0.0.1:${redirect.port}/callback`);
    cb.searchParams.set("state", u.searchParams.get("state")!);
    cb.searchParams.set("code", "the-code");
    cb.searchParams.set("scope", ALL_SCOPES);
    setTimeout(() => void fetch(cb).then((r) => r.text()).catch(() => undefined), 0);
  };
  return { openBrowser, opened };
}

const tokenResponse = () => ({
  token_type: "Bearer",
  access_token: "SECRET-ACCESS-TOKEN",
  refresh_token: "SECRET-REFRESH-TOKEN",
  expires_at: Math.floor(Date.now() / 1000) + 3600,
  expires_in: 3600,
  athlete: athlete(),
});

/** A Strava token endpoint answering with the given statuses in turn (200 gives tokens). */
export function tokenEndpoint(...statuses: number[]) {
  let i = 0;
  return fakeFetch((url) => {
    if (url.pathname !== "/oauth/token") throw new Error(`unexpected fetch ${url.href}`);
    const status = statuses[Math.min(i++, statuses.length - 1)] ?? 200;
    return status === 200 ? json(tokenResponse()) : json({ message: "Bad Request" }, status);
  });
}
