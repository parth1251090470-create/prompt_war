import { createHash } from "node:crypto";
import type { EventInput, FinalPlan, StreamEvent } from "@/lib/schemas/event";

/** A finished plan with the events that produced it, so a cache hit replays the full trail. */
export interface CachedPlanEntry {
  plan: FinalPlan;
  events: StreamEvent[];
  createdAt: number;
}

const DEFAULT_TTL_MS = 5 * 60 * 1000;
const cache = new Map<string, CachedPlanEntry>();

/**
 * Computes a deterministic SHA-256 cache key across all normalized event inputs.
 */
export function computePlanCacheKey(input: EventInput): string {
  const normalized = JSON.stringify({
    // Case is kept: a cache hit replays the stored plan, whose title shows this text.
    eventType: input.eventType.trim(),
    date: input.date.trim(),
    budget: input.budget,
    currency: input.currency,
    guests: input.guests,
    startTime: input.startTime,
    location: input.location.trim(),
    requirements: input.requirements.trim(),
  });
  return createHash("sha256").update(normalized).digest("hex");
}

/**
 * Reads a cached plan + recorded SSE trail if present and not expired.
 */
export function getCachedPlan(
  key: string,
  ttlMs = DEFAULT_TTL_MS,
  now: number = Date.now()
): CachedPlanEntry | null {
  const entry = cache.get(key);
  if (!entry) return null;
  if (now - entry.createdAt > ttlMs) {
    cache.delete(key);
    return null;
  }
  return entry;
}

/**
 * Stores a completed plan and its SSE event trail in the per-instance cache.
 */
export function setCachedPlan(
  key: string,
  plan: FinalPlan,
  events: StreamEvent[],
  now: number = Date.now()
): void {
  if (cache.size >= 100) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey) cache.delete(oldestKey);
  }
  cache.set(key, { plan, events, createdAt: now });
}

/**
 * Clears the in-memory plan cache (for tests).
 */
export function clearPlanCache(): void {
  cache.clear();
}
