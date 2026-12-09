import { afterEach, describe, expect, it, vi } from "vitest";
import { consumeRateLimit } from "@/lib/security/sharedRateLimit";
import { clearRateLimitStore } from "@/lib/security/rateLimit";

const env = {
  UPSTASH_REDIS_REST_URL: "https://example-redis.upstash.io/",
  UPSTASH_REDIS_REST_TOKEN: "test-token",
};

const reply = (count: number, ttl: number) =>
  Response.json([{ result: count }, { result: 1 }, { result: ttl }]);

describe("consumeRateLimit", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    clearRateLimitStore();
  });

  it("uses the in-memory limiter when no shared store is configured", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const first = await consumeRateLimit("203.0.113.1", 1, 60_000, 0, {});
    const second = await consumeRateLimit("203.0.113.1", 1, 60_000, 1, {});
    expect([first.allowed, second.allowed]).toEqual([true, false]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("counts in Upstash with one atomic pipeline and never sends the raw address", async () => {
    const fetchMock = vi.fn(async () => reply(3, 42_000));
    vi.stubGlobal("fetch", fetchMock);
    const result = await consumeRateLimit("203.0.113.7", 10, 60_000, 1_000, env);

    expect(result).toEqual({ allowed: true, remaining: 7, resetAt: 43_000 });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://example-redis.upstash.io/pipeline");
    expect(init.headers).toMatchObject({ Authorization: "Bearer test-token" });
    const commands = JSON.parse(String(init.body)) as string[][];
    expect(commands.map((c) => c[0])).toEqual(["INCR", "PEXPIRE", "PTTL"]);
    expect(String(init.body)).not.toContain("203.0.113.7");
  });

  it("blocks once the shared count passes the limit", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => reply(11, 5_000))
    );
    const result = await consumeRateLimit("203.0.113.8", 10, 60_000, 0, env);
    expect(result).toEqual({ allowed: false, remaining: 0, resetAt: 5_000 });
  });

  it("falls back to the in-memory limiter when the store fails", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    for (const failure of [
      async () => new Response("down", { status: 503 }),
      async () => Response.json([{ error: "WRONGTYPE" }]),
      async () => {
        throw new Error("timeout");
      },
    ]) {
      vi.stubGlobal("fetch", vi.fn(failure));
      const result = await consumeRateLimit("203.0.113.9", 100, 60_000, 0, env);
      expect(result.allowed).toBe(true);
    }
    expect(warn).toHaveBeenCalledTimes(3);
  });
});
