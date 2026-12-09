const DEFAULT_TRUSTED_PROXY_HOPS = 1;

/**
 * Reads how many reverse proxies sit in front of the app (TRUST_PROXY_HOPS).
 * Falls back to 1, the usual setup (Vercel, nginx, Cloudflare, a load balancer).
 */
export function readTrustedProxyHops(
  env: Record<string, string | undefined> = process.env
): number {
  const raw = env.TRUST_PROXY_HOPS?.trim();
  if (!raw) return DEFAULT_TRUSTED_PROXY_HOPS;
  const hops = Number(raw);
  return Number.isInteger(hops) && hops >= 0 ? hops : DEFAULT_TRUSTED_PROXY_HOPS;
}

/**
 * Resolves the client IP used as the rate-limit key.
 *
 * Every proxy appends the address it received the request from to the right of
 * `x-forwarded-for`, so only the entries added by your own proxies can be trusted;
 * anything further left was supplied by the client and can be forged. The client
 * address is therefore the entry `trustedHops` positions from the right.
 *
 * With `trustedHops = 0` forwarding headers are ignored entirely and every request
 * shares one bucket, because Next.js route handlers do not expose the socket address.
 */
export function getClientIp(
  headers: Headers,
  trustedHops: number = readTrustedProxyHops()
): string {
  if (trustedHops <= 0) return "unknown";

  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) {
    const hops = forwarded
      .split(",")
      .map((part) => part.trim())
      .filter(Boolean);
    const client = hops[Math.max(0, hops.length - trustedHops)];
    if (client) return client;
  }

  return headers.get("x-real-ip")?.trim() || "unknown";
}
