interface RateLimitEntry {
  timestamps: number[];
}

/** Whether a request may go ahead, how many are left, and when the window resets (epoch ms). */
export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  resetAt: number;
}

const store = new Map<string, RateLimitEntry>();

/**
 * In-memory sliding-window IP rate limiter (per-instance).
 * Default: 10 requests per 60 seconds.
 */
export function checkRateLimit(
  ip: string,
  limit = 10,
  windowMs = 60_000,
  now: number = Date.now()
): RateLimitResult {
  const key = ip.trim() || "unknown";
  const windowStart = now - windowMs;

  const existing = store.get(key);
  const recent = existing ? existing.timestamps.filter((ts) => ts > windowStart) : [];

  // The window resets when its oldest request expires.
  const windowOpenedAt = recent[0] ?? now;
  if (recent.length >= limit) {
    store.set(key, { timestamps: recent });
    return {
      allowed: false,
      remaining: 0,
      resetAt: windowOpenedAt + windowMs,
    };
  }

  recent.push(now);
  store.set(key, { timestamps: recent });

  // Opportunistic cleanup to keep memory bounded
  if (store.size > 1000) {
    for (const [k, entry] of store.entries()) {
      const valid = entry.timestamps.filter((ts) => ts > windowStart);
      if (valid.length === 0) {
        store.delete(k);
      } else {
        store.set(k, { timestamps: valid });
      }
    }
  }

  return {
    allowed: true,
    remaining: Math.max(0, limit - recent.length),
    resetAt: windowOpenedAt + windowMs,
  };
}

/**
 * Clears the in-memory rate limit store (for tests).
 */
export function clearRateLimitStore(): void {
  store.clear();
}
