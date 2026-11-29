import { vi } from "vitest";

export type Handler = (url: URL, init: RequestInit) => Response | Promise<Response>;

/** A fetch stand-in that routes by URL and records every call. */
export function fakeFetch(handler: Handler) {
  const fn = vi.fn(async (input: string | URL | Request, init: RequestInit = {}) => {
    const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
    return handler(url, init);
  });
  return fn as typeof fn & typeof fetch;
}

export function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });
}

export function formBody(init: RequestInit): URLSearchParams {
  return new URLSearchParams(String(init.body));
}
