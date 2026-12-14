import { createHash } from "node:crypto";
import { checkRateLimit, type RateLimitResult } from "@/lib/security/rateLimit";
import { logger } from "@/lib/logger";

/** How long the shared store may take before the in-memory limiter is used instead. */
const STORE_TIMEOUT_MS = 800;
const KEY_PREFIX = "agent-trio:rl:";

interface UpstashConfig {
  url: string;
  token: string;
}

function upstashConfig(
  env: Record<string, string | undefined> = process.env
): UpstashConfig | null {
  const url = env.UPSTASH_REDIS_REST_URL?.trim();
  const token = env.UPSTASH_REDIS_REST_TOKEN?.trim();
  return url && token ? { url: url.replace(/\/+$/, ""), token } : null;
}

/** The store never sees raw client addresses, only a hash of them. */
function storeKey(clientKey: string): string {
  return KEY_PREFIX + createHash("sha256").update(clientKey).digest("hex").slice(0, 32);
}

/**
 * Fixed-window counter in Upstash Redis (REST API): one atomic pipeline increments the
 * client's counter, starts its window on the first request, and reads the time left.
 */
async function upstashRateLimit(
  config: UpstashConfig,
  clientKey: string,
  limit: number,
  windowMs: number,
  now: number
): Promise<RateLimitResult> {
  const key = storeKey(clientKey);
  const response = await fetch(`${config.url}/pipeline`, {
    method: "POST",
    headers: { Authorization: `Bearer ${config.token}`, "Content-Type": "application/json" },
    body: JSON.stringify([
      ["INCR", key],
      ["PEXPIRE", key, String(windowMs), "NX"],
      ["PTTL", key],
    ]),
    signal: AbortSignal.timeout(STORE_TIMEOUT_MS),
    cache: "no-store",
  });
  if (!response.ok) throw new Error(`Rate limit store returned HTTP ${response.status}`);

  const [count, , ttl] = (await response.json()) as Array<{ result?: unknown; error?: string }>;
  if (typeof count?.result !== "number") throw new Error("Unexpected rate limit store reply");
  const msLeft = typeof ttl?.result === "number" && ttl.result > 0 ? ttl.result : windowMs;
  return {
    allowed: count.result <= limit,
    remaining: Math.max(0, limit - count.result),
    resetAt: now + msLeft,
  };
}

/**
 * Rate limit shared by every server instance when Upstash Redis is configured
 * (UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN), so limits hold across
 * serverless instances and restarts. Without it, or if the store is slow or down, the
 * per-instance in-memory limiter is used, so a store outage never blocks planning.
 */
export async function consumeRateLimit(
  clientKey: string,
  limit: number,
  windowMs: number,
  now: number = Date.now(),
  env: Record<string, string | undefined> = process.env
): Promise<RateLimitResult> {
  const config = upstashConfig(env);
  if (config) {
    try {
      return await upstashRateLimit(config, clientKey, limit, windowMs, now);
    } catch (err) {
      logger.warn("rate-limit", "Shared store unavailable; using the in-memory limiter.", err);
    }
  }
  return checkRateLimit(clientKey, limit, windowMs, now);
}
