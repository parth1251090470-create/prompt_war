import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { NextRequest } from "next/server";
import { POST } from "@/app/api/plan/route";
import { clearPlanCache } from "@/lib/cache/planCache";
import { clearRateLimitStore } from "@/lib/security/rateLimit";
import type { StreamEvent } from "@/lib/schemas/event";

const input = {
  eventType: "Route Test Gala",
  date: "2099-06-01",
  budget: 100000,
  currency: "INR",
  guests: 80,
  startTime: "19:00",
  location: "Pune",
  requirements: "Wheelchair access",
};

function makeRequest(ip: string): NextRequest {
  return new Request("http://localhost/api/plan", {
    method: "POST",
    headers: { "content-type": "application/json", "x-forwarded-for": ip },
    body: JSON.stringify(input),
  }) as unknown as NextRequest;
}

function parseEvents(body: string): StreamEvent[] {
  return body
    .split("\n\n")
    .filter((chunk) => chunk.startsWith("data: "))
    .map((chunk) => JSON.parse(chunk.slice(6)) as StreamEvent);
}

describe("POST /api/plan (Demo Mode)", () => {
  beforeEach(() => {
    vi.stubEnv("GROQ_API_KEY", "");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    clearPlanCache();
    clearRateLimitStore();
  });

  it("streams a complete plan, then replays it from cache without stream errors", async () => {
    const first = parseEvents(await (await POST(makeRequest("203.0.113.1"))).text());
    const firstComplete = first.at(-1);
    expect(firstComplete?.type).toBe("complete");
    expect(firstComplete?.type === "complete" && firstComplete.cached).toBe(false);

    const replay = parseEvents(await (await POST(makeRequest("203.0.113.1"))).text());
    const replayComplete = replay.at(-1);
    expect(replayComplete?.type).toBe("complete");
    expect(replayComplete?.type === "complete" && replayComplete.cached).toBe(true);
    expect(replay).toHaveLength(first.length);
  });

  it("returns 400 with field errors for invalid input", async () => {
    const res = await POST(
      new Request("http://localhost/api/plan", {
        method: "POST",
        headers: { "content-type": "application/json", "x-forwarded-for": "203.0.113.2" },
        body: JSON.stringify({ ...input, guests: 0 }),
      }) as unknown as NextRequest
    );
    expect(res.status).toBe(400);
    const payload = (await res.json()) as { fieldErrors: Record<string, string[]> };
    expect(payload.fieldErrors.guests).toBeDefined();
  });

  it("returns 429 after 10 requests from the same client within a minute", async () => {
    for (let i = 0; i < 10; i++) {
      const res = await POST(makeRequest("203.0.113.3"));
      await res.text();
    }
    const blocked = await POST(makeRequest("203.0.113.3"));
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get("Retry-After")).toBeTruthy();
  });
});

describe("POST /api/plan request guard", () => {
  afterEach(() => clearRateLimitStore());

  const post = (headers: Record<string, string>) =>
    POST(
      new Request("http://localhost/api/plan", {
        method: "POST",
        headers: { "x-forwarded-for": "203.0.113.50", ...headers },
        body: JSON.stringify(input),
      }) as unknown as NextRequest
    );

  it("rejects a body that is not sent as JSON with 415", async () => {
    expect((await post({ "content-type": "text/plain" })).status).toBe(415);
    expect((await post({})).status).toBe(415);
  });

  it("rejects requests from another website with 403", async () => {
    const json = { "content-type": "application/json" };
    expect((await post({ ...json, origin: "https://evil.example" })).status).toBe(403);
    expect((await post({ ...json, "sec-fetch-site": "cross-site" })).status).toBe(403);
    expect((await post({ ...json, origin: "not a url" })).status).toBe(403);
  });

  it("accepts same-origin browser requests and the proxy's forwarded host", async () => {
    const json = { "content-type": "application/json; charset=utf-8" };
    const sameOrigin = await post({
      ...json,
      origin: "http://localhost",
      "sec-fetch-site": "same-origin",
    });
    expect(sameOrigin.status).toBe(200);
    await sameOrigin.body?.cancel();
    const proxied = await post({
      ...json,
      origin: "https://planner.example.com",
      "x-forwarded-host": "planner.example.com",
    });
    expect(proxied.status).toBe(200);
    await proxied.body?.cancel();
  });
});
