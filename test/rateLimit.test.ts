import { describe, expect, test, vi } from "vitest";
import { isStravaError } from "../src/api/errors.js";
import { effectiveUsage, parseHeaders, RateLimiter, type UsageStore } from "../src/api/rateLimit.js";

function headers(read: [string, string] | null, overall: [string, string] | null = ["200,2000", "10,100"]): Headers {
  const h = new Headers();
  if (overall) {
    h.set("X-RateLimit-Limit", overall[0]);
    h.set("X-RateLimit-Usage", overall[1]);
  }
  if (read) {
    h.set("X-ReadRateLimit-Limit", read[0]);
    h.set("X-ReadRateLimit-Usage", read[1]);
  }
  return h;
}

function clockAt(iso: string) {
  let t = new Date(iso);
  const clock = () => t;
  const set = (s: string) => (t = new Date(s));
  return { clock, set };
}

function memStore(): UsageStore & { value?: string } {
  const s: UsageStore & { value?: string } = {
    load: () => s.value,
    save: (j) => (s.value = j),
  };
  return s;
}

describe("parseHeaders", () => {
  test("parses read and overall limits", () => {
    const s = parseHeaders(headers(["100,1000", "37,412"]), new Date("2026-11-28T10:00:00Z"))!;
    expect(s.read).toEqual({ short: { limit: 100, usage: 37 }, daily: { limit: 1000, usage: 412 } });
    expect(s.overall?.short).toEqual({ limit: 200, usage: 10 });
  });

  test("returns undefined without headers", () => {
    expect(parseHeaders(new Headers(), new Date())).toBeUndefined();
  });
});

describe("window rollover", () => {
  const snap = parseHeaders(headers(["100,1000", "37,412"]), new Date("2026-11-28T10:14:00Z"))!;

  test("15-minute window resets at the quarter-hour boundary", () => {
    expect(effectiveUsage(snap, new Date("2026-11-28T10:14:59Z")).read?.short.usage).toBe(37);
    const after = effectiveUsage(snap, new Date("2026-11-28T10:16:00Z"));
    expect(after.read?.short.usage).toBe(0);
    expect(after.read?.daily.usage).toBe(412);
  });

  test("daily window resets at UTC midnight", () => {
    const next = effectiveUsage(snap, new Date("2026-11-29T00:00:01Z"));
    expect(next.read?.daily.usage).toBe(0);
  });
});

describe("RateLimiter budget", () => {
  test("background refused at 82/100, interactive allowed", () => {
    const { clock } = clockAt("2026-11-28T10:01:00Z");
    const rl = new RateLimiter(clock);
    rl.record(headers(["100,1000", "82,300"]));
    expect(() => rl.checkBudget("background")).toThrowError(expect.objectContaining({ kind: "budget_exhausted" }));
    expect(() => rl.checkBudget("interactive")).not.toThrow();
  });

  test("budget_exhausted carries the reset time of the exhausted window", () => {
    const rl = new RateLimiter(clockAt("2026-11-28T10:07:00Z").clock);
    rl.record(headers(["100,1000", "80,300"]));
    expect(() => rl.checkBudget("background")).toThrowError(
      expect.objectContaining({ kind: "budget_exhausted", resetAt: new Date("2026-11-28T10:15:00Z") }),
    );
    const daily = new RateLimiter(clockAt("2026-11-28T10:07:00Z").clock);
    daily.record(headers(["100,1000", "5,850"]));
    expect(() => daily.checkBudget("background")).toThrowError(
      expect.objectContaining({ kind: "budget_exhausted", resetAt: new Date("2026-11-29T00:00:00Z") }),
    );
  });

  test("daily budget also counts", () => {
    const rl = new RateLimiter(clockAt("2026-11-28T10:01:00Z").clock);
    rl.record(headers(["100,1000", "5,800"]));
    expect(() => rl.checkBudget("background")).toThrow();
  });

  test("falls back to overall limits without read headers", () => {
    const rl = new RateLimiter(clockAt("2026-11-28T10:01:00Z").clock);
    rl.record(headers(null, ["200,2000", "170,300"]));
    expect(() => rl.checkBudget("background")).toThrow();
  });

  test("no snapshot means no pressure", () => {
    expect(() => new RateLimiter().checkBudget("background")).not.toThrow();
  });

  test("background allowed again after the window rolls over", () => {
    const c = clockAt("2026-11-28T10:01:00Z");
    const rl = new RateLimiter(c.clock);
    rl.record(headers(["100,1000", "90,300"]));
    c.set("2026-11-28T10:15:00Z");
    expect(() => rl.checkBudget("background")).not.toThrow();
  });
});

describe("RateLimiter 429", () => {
  test("locks all requests until the next quarter hour", () => {
    const c = clockAt("2026-11-28T10:07:00Z");
    const rl = new RateLimiter(c.clock);
    const reset = rl.recordRateLimited(headers(["100,1000", "100,400"]));
    expect(reset.toISOString()).toBe("2026-11-28T10:15:00.000Z");
    for (const p of ["interactive", "background"] as const) {
      try {
        rl.checkBudget(p);
        expect.unreachable();
      } catch (err) {
        expect(isStravaError(err, "rate_limited")).toBe(true);
        expect((err as { resetAt: Date }).resetAt.toISOString()).toBe("2026-11-28T10:15:00.000Z");
      }
    }
    c.set("2026-11-28T10:15:00Z");
    expect(() => rl.checkBudget("interactive")).not.toThrow();
  });

  test("locks until UTC midnight when the daily limit is hit", () => {
    const rl = new RateLimiter(clockAt("2026-11-28T10:07:00Z").clock);
    expect(rl.recordRateLimited(headers(["100,1000", "20,1000"])).toISOString()).toBe("2026-11-29T00:00:00.000Z");
  });
});

describe("RateLimiter persistence and events", () => {
  test("snapshot survives restart within the window", () => {
    const store = memStore();
    const c = clockAt("2026-11-28T10:01:00Z");
    new RateLimiter(c.clock, store).record(headers(["100,1000", "90,500"]));
    c.set("2026-11-28T10:05:00Z");
    const reloaded = new RateLimiter(c.clock, store);
    expect(reloaded.current()?.read?.short).toEqual({ limit: 100, usage: 90 });
  });

  test("lock survives restart", () => {
    const store = memStore();
    const c = clockAt("2026-11-28T10:07:00Z");
    new RateLimiter(c.clock, store).recordRateLimited(headers(["100,1000", "100,400"]));
    expect(() => new RateLimiter(c.clock, store).checkBudget("interactive")).toThrow();
  });

  test("corrupt stored snapshot is ignored", () => {
    const store = memStore();
    store.value = "{nope";
    expect(new RateLimiter(undefined, store).current()).toBeUndefined();
  });

  test("subscribers are notified", () => {
    const rl = new RateLimiter();
    const fn = vi.fn();
    const unsub = rl.subscribe(fn);
    rl.record(headers(["100,1000", "1,1"]));
    expect(fn).toHaveBeenCalledTimes(1);
    expect(rl.getSnapshot()?.read?.short.usage).toBe(1);
    unsub();
    rl.record(headers(["100,1000", "2,2"]));
    expect(fn).toHaveBeenCalledTimes(1);
  });
});
