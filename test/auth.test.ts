import { existsSync, statSync, writeFileSync, readdirSync } from "node:fs";
import net from "node:net";
import path from "node:path";
import { describe, expect, test, vi } from "vitest";
import { isStravaError } from "../src/api/errors.js";
import type { Config } from "../src/config.js";
import { logout, runAuthFlow } from "../src/auth/flow.js";
import { TokenManager } from "../src/auth/refresh.js";
import { type StoredTokens, TokenStore } from "../src/auth/tokenStore.js";
import { AuthError } from "../src/errors.js";
import { athlete } from "./helpers/fixtures.js";
import { fakeFetch, formBody, json } from "./helpers/fakeFetch.js";
import { tmpDir } from "./helpers/tmp.js";

const NOW = new Date("2026-11-28T12:00:00Z");
const nowS = NOW.getTime() / 1000;

function store(): TokenStore {
  return new TokenStore(path.join(tmpDir(), "tokens.json"));
}

function tokens(over: Partial<StoredTokens> = {}): StoredTokens {
  return {
    accessToken: "access-1",
    refreshToken: "refresh-1",
    expiresAt: nowS + 3600,
    scopes: ["read", "activity:read_all", "profile:read_all"],
    athleteId: 42,
    ...over,
  };
}

const creds = () => ({ clientId: "123", clientSecret: "shh" });

function config(over: Partial<Config["strava"]> = {}): Config {
  return { path: "/x/config.toml", units: "metric", strava: { clientId: "123", clientSecret: "shh", redirectPort: 0, ...over }, sync: { intervalMinutes: 15 }, export: { directory: "/x/Downloads" } };
}

describe("TokenStore", () => {
  test("writes with mode 0600 and round-trips", () => {
    const s = store();
    s.write(tokens());
    expect(statSync(s.file).mode & 0o777).toBe(0o600);
    expect(s.read()).toEqual(tokens());
    // atomic write leaves no temp file behind
    expect(readdirSync(path.dirname(s.file))).toEqual(["tokens.json"]);
  });

  test("corrupt or incomplete file means signed out", () => {
    const s = store();
    writeFileSync(s.file, "{not json");
    expect(s.read()).toBeUndefined();
    writeFileSync(s.file, '{"accessToken":"x"}');
    expect(s.read()).toBeUndefined();
  });

  test("delete", () => {
    const s = store();
    expect(s.delete()).toBe(false);
    s.write(tokens());
    expect(s.delete()).toBe(true);
    expect(existsSync(s.file)).toBe(false);
  });
});

describe("TokenManager", () => {
  const refreshed = { token_type: "Bearer", access_token: "access-2", refresh_token: "refresh-2", expires_at: nowS + 21600, expires_in: 21600 };

  test("returns the current token when not near expiry", async () => {
    const s = store();
    s.write(tokens());
    const f = fakeFetch(() => json(refreshed));
    const tm = new TokenManager({ store: s, credentials: creds, fetch: f, clock: () => NOW });
    expect(await tm.getValidAccessToken()).toBe("access-1");
    expect(f).not.toHaveBeenCalled();
  });

  test("refreshes when expiring within 5 minutes and saves rotated tokens", async () => {
    const s = store();
    s.write(tokens({ expiresAt: nowS + 120 }));
    const f = fakeFetch((_url, init) => {
      const body = formBody(init);
      expect(body.get("grant_type")).toBe("refresh_token");
      expect(body.get("refresh_token")).toBe("refresh-1");
      return json(refreshed);
    });
    const tm = new TokenManager({ store: s, credentials: creds, fetch: f, clock: () => NOW });
    expect(await tm.getValidAccessToken()).toBe("access-2");
    expect(s.read()).toMatchObject({ accessToken: "access-2", refreshToken: "refresh-2", athleteId: 42 });
  });

  test("concurrent callers share a single refresh", async () => {
    const s = store();
    s.write(tokens({ expiresAt: nowS - 10 }));
    const f = fakeFetch(async () => {
      await new Promise((r) => setTimeout(r, 20));
      return json(refreshed);
    });
    const tm = new TokenManager({ store: s, credentials: creds, fetch: f, clock: () => NOW });
    const results = await Promise.all([tm.getValidAccessToken(), tm.getValidAccessToken(), tm.getValidAccessToken()]);
    expect(results).toEqual(["access-2", "access-2", "access-2"]);
    expect(f).toHaveBeenCalledTimes(1);
  });

  test.each([400, 401])("revoked refresh token (%i) means not signed in", async (status) => {
    const s = store();
    s.write(tokens({ expiresAt: nowS - 10 }));
    const tm = new TokenManager({ store: s, credentials: creds, fetch: fakeFetch(() => json({}, status)), clock: () => NOW });
    const err = await tm.getValidAccessToken().catch((e: unknown) => e);
    expect(isStravaError(err, "not_signed_in")).toBe(true);
    expect((err as Error).message).toContain("strava-tui auth");
    expect(s.read()).toBeUndefined();
  });

  test("no tokens means not signed in", async () => {
    const tm = new TokenManager({ store: store(), credentials: creds, fetch: fakeFetch(() => json({})) });
    await expect(tm.getValidAccessToken()).rejects.toMatchObject({ kind: "not_signed_in" });
  });
});

/** Start a flow and return a helper to hit its callback server like a browser would. */
async function startFlow(
  opts: { fetch?: typeof fetch; timeoutMs?: number; openFails?: boolean; config?: Config; credentials?: { clientId: string; clientSecret: string } } = {},
) {
  const s = store();
  const lines: string[] = [];
  let authorize!: URL;
  let opened!: () => void;
  const openedP = new Promise<void>((r) => (opened = r));
  const exchange =
    opts.fetch ??
    fakeFetch((url, init) => {
      expect(url.pathname).toBe("/oauth/token");
      expect(formBody(init).get("code")).toBe("the-code");
      return json({ token_type: "Bearer", access_token: "a", refresh_token: "r", expires_at: nowS + 3600, expires_in: 3600, athlete: athlete() });
    });
  const flow = runAuthFlow({
    config: opts.config ?? config(),
    credentials: opts.credentials,
    tokenStore: s,
    fetch: exchange,
    port: 0,
    timeoutMs: opts.timeoutMs ?? 5000,
    print: (l) => lines.push(l),
    openBrowser: async (u) => {
      authorize = new URL(u);
      opened();
      if (opts.openFails) throw new Error("no browser");
    },
  });
  flow.catch(() => undefined); // avoid unhandled rejection noise; tests await it
  await openedP;
  const redirect = new URL(authorize.searchParams.get("redirect_uri")!);
  const callback = (params: Record<string, string>) => {
    const u = new URL(`http://127.0.0.1:${redirect.port}/callback`);
    for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
    return fetch(u);
  };
  const state = authorize.searchParams.get("state")!;
  return { flow, store: s, lines, authorize, callback, state, exchange };
}

const ALL_SCOPES = "read,activity:read_all,profile:read_all";

describe("runAuthFlow", () => {
  test("builds the authorize URL with scopes, localhost redirect and state", async () => {
    const t = await startFlow();
    expect(t.authorize.origin + t.authorize.pathname).toBe("https://www.strava.com/oauth/authorize");
    expect(t.authorize.searchParams.get("scope")).toBe(ALL_SCOPES);
    expect(t.authorize.searchParams.get("redirect_uri")).toMatch(/^http:\/\/localhost:\d+\/callback$/);
    expect(t.state).toMatch(/^[0-9a-f]{32}$/);
    expect(t.lines.join("\n")).toContain(t.authorize.toString());
    await t.callback({ state: t.state, error: "access_denied" });
    await expect(t.flow).rejects.toThrow();
  });

  test("successful sign-in stores tokens and shows a success page", async () => {
    const t = await startFlow();
    const res = await t.callback({ state: t.state, code: "the-code", scope: ALL_SCOPES });
    expect(await res.text()).toContain("Signed in");
    const a = await t.flow;
    expect(a.firstname).toBe("Ada");
    expect(t.store.read()).toMatchObject({ accessToken: "a", athleteId: 42, scopes: ALL_SCOPES.split(",") });
    expect(statSync(t.store.file).mode & 0o777).toBe(0o600);
  });

  test("browser failure still prints the URL and keeps waiting", async () => {
    const t = await startFlow({ openFails: true });
    expect(t.lines.join("\n")).toContain("open the link above manually");
    await t.callback({ state: t.state, code: "the-code", scope: ALL_SCOPES });
    await expect(t.flow).resolves.toMatchObject({ id: 42 });
  });

  test("state mismatch is ignored and the flow keeps waiting", async () => {
    const t = await startFlow();
    const bad = await t.callback({ state: "wrong", code: "evil", scope: ALL_SCOPES });
    expect(bad.status).toBe(400);
    expect(t.exchange).not.toHaveBeenCalled();
    await t.callback({ state: t.state, code: "the-code", scope: ALL_SCOPES });
    await expect(t.flow).resolves.toMatchObject({ id: 42 });
  });

  test("denial fails without storing tokens", async () => {
    const t = await startFlow();
    const res = await t.callback({ state: t.state, error: "access_denied" });
    expect(await res.text()).toContain("Access denied");
    await expect(t.flow).rejects.toThrow(/denied/);
    expect(t.store.read()).toBeUndefined();
  });

  test("missing activity:read_all is rejected", async () => {
    const t = await startFlow();
    await t.callback({ state: t.state, code: "the-code", scope: "read,profile:read_all" });
    await expect(t.flow).rejects.toThrow(/activity:read_all/);
    expect(t.exchange).not.toHaveBeenCalled();
    expect(t.store.read()).toBeUndefined();
  });

  test("times out", async () => {
    const t = await startFlow({ timeoutMs: 50 });
    await expect(t.flow).rejects.toThrow(/Timed out/);
  });

  test.each([400, 401])("code exchange rejected with %i is invalid_client, shows an error page and stores nothing", async (status) => {
    const t = await startFlow({ fetch: fakeFetch(() => json({ message: "Bad Request" }, status)) });
    const res = await t.callback({ state: t.state, code: "the-code", scope: ALL_SCOPES });
    expect(await res.text()).toContain("Sign-in failed");
    const err = await t.flow.catch((e: unknown) => e);
    expect(err).toBeInstanceOf(AuthError);
    expect((err as AuthError).reason).toBe("invalid_client");
    expect((err as Error).message).toMatch(/client ID or client secret/);
    expect((err as Error).message).toContain("strava-tui setup");
    expect(t.store.read()).toBeUndefined();
  });

  test("other exchange failures are not invalid_client", async () => {
    const t = await startFlow({ fetch: fakeFetch(() => json({}, 503)) });
    await t.callback({ state: t.state, code: "the-code", scope: ALL_SCOPES });
    const err = await t.flow.catch((e: unknown) => e);
    expect((err as AuthError).reason).toBe("other");
    expect((err as Error).message).toContain("503");
  });

  test("the credentials option wins over config and env", async () => {
    const t = await startFlow({
      config: config({ clientId: "999", clientSecret: "from-env" }),
      credentials: { clientId: "555", clientSecret: "typed" },
    });
    expect(t.authorize.searchParams.get("client_id")).toBe("555");
    await t.callback({ state: t.state, code: "the-code", scope: ALL_SCOPES });
    await t.flow;
    const body = formBody(vi.mocked(t.exchange).mock.calls[0]![1]!);
    expect(body.get("client_id")).toBe("555");
    expect(body.get("client_secret")).toBe("typed");
  });

  test("the credentials option works when none are configured", async () => {
    const t = await startFlow({
      config: config({ clientId: undefined, clientSecret: undefined }),
      credentials: { clientId: "555", clientSecret: "typed" },
    });
    await t.callback({ state: t.state, code: "the-code", scope: ALL_SCOPES });
    await expect(t.flow).resolves.toMatchObject({ id: 42 });
  });

  test("port in use fails immediately naming the port", async () => {
    const blocker = net.createServer();
    await new Promise<void>((r) => blocker.listen(0, "127.0.0.1", r));
    const port = (blocker.address() as net.AddressInfo).port;
    try {
      const err = await runAuthFlow({
        config: config({ redirectPort: port }),
        tokenStore: store(),
        openBrowser: vi.fn(),
        print: () => undefined,
      }).catch((e: unknown) => e);
      expect(err).toBeInstanceOf(AuthError);
      expect((err as Error).message).toContain(String(port));
      expect((err as Error).message).toContain("redirect_port");
    } finally {
      blocker.close();
    }
  });

  test("missing credentials explain how to set up a Strava app", async () => {
    const err = await runAuthFlow({
      config: config({ clientSecret: undefined }),
      tokenStore: store(),
      openBrowser: vi.fn(),
      print: () => undefined,
    }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(AuthError);
    expect((err as AuthError).reason).toBe("not_configured");
    expect((err as Error).message).toContain("strava-tui setup");
    expect((err as Error).message).toContain("https://www.strava.com/settings/api");
    expect((err as Error).message).toContain("localhost");
  });
});

describe("logout", () => {
  test("revokes the refresh token with HTTP Basic auth and deletes tokens", async () => {
    const s = store();
    s.write(tokens());
    const f = fakeFetch((url, init) => {
      expect(url.href).toBe("https://www.strava.com/oauth/revoke");
      expect(init.method).toBe("POST");
      expect(formBody(init).get("token")).toBe("refresh-1");
      expect([...formBody(init).keys()]).toEqual(["token"]);
      const headers = new Headers(init.headers);
      expect(headers.get("authorization")).toBe(`Basic ${Buffer.from("123:shh").toString("base64")}`);
      expect(headers.get("content-type")).toBe("application/x-www-form-urlencoded");
      expect(init.signal).toBeInstanceOf(AbortSignal);
      return json({});
    });
    expect(await logout({ tokenStore: s, credentials: creds(), fetch: f })).toEqual({ wasSignedIn: true, revoked: true, skipped: false });
    expect(f).toHaveBeenCalledTimes(1);
    expect(s.read()).toBeUndefined();
  });

  test("503: tokens still deleted, not revoked", async () => {
    const s = store();
    s.write(tokens());
    expect(await logout({ tokenStore: s, credentials: creds(), fetch: fakeFetch(() => json({}, 503)) })).toEqual({
      wasSignedIn: true,
      revoked: false,
      skipped: false,
    });
    expect(existsSync(s.file)).toBe(false);
  });

  test("offline: tokens still deleted, revoke reported as failed", async () => {
    const s = store();
    s.write(tokens());
    const f = fakeFetch(() => {
      throw new TypeError("fetch failed");
    });
    expect(await logout({ tokenStore: s, credentials: creds(), fetch: f })).toEqual({ wasSignedIn: true, revoked: false, skipped: false });
    expect(existsSync(s.file)).toBe(false);
  });

  test("no credentials: no request, tokens deleted, revoke skipped", async () => {
    const s = store();
    s.write(tokens());
    const f = fakeFetch(() => json({}));
    expect(await logout({ tokenStore: s, fetch: f })).toEqual({ wasSignedIn: true, revoked: false, skipped: true });
    expect(f).not.toHaveBeenCalled();
    expect(existsSync(s.file)).toBe(false);
  });

  test("not signed in", async () => {
    const f = fakeFetch(() => json({}));
    expect(await logout({ tokenStore: store(), credentials: creds(), fetch: f })).toEqual({ wasSignedIn: false, revoked: false, skipped: false });
    expect(f).not.toHaveBeenCalled();
  });
});
