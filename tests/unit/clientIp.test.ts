import { describe, expect, it } from "vitest";
import { getClientIp, readTrustedProxyHops } from "@/lib/security/clientIp";

const withHeaders = (entries: Record<string, string>) => new Headers(entries);

describe("getClientIp", () => {
  it("uses the entry added by the trusted proxy, ignoring client-forged entries", () => {
    const headers = withHeaders({ "x-forwarded-for": "6.6.6.6, 203.0.113.7" });
    expect(getClientIp(headers, 1)).toBe("203.0.113.7");
  });

  it("walks further left for each additional trusted proxy hop", () => {
    const headers = withHeaders({ "x-forwarded-for": "6.6.6.6, 203.0.113.7, 10.0.0.2" });
    expect(getClientIp(headers, 2)).toBe("203.0.113.7");
  });

  it("falls back to x-real-ip, then to a shared bucket", () => {
    expect(getClientIp(withHeaders({ "x-real-ip": "198.51.100.4" }), 1)).toBe("198.51.100.4");
    expect(getClientIp(withHeaders({}), 1)).toBe("unknown");
  });

  it("ignores forwarding headers entirely when no proxy is trusted", () => {
    const headers = withHeaders({ "x-forwarded-for": "203.0.113.7", "x-real-ip": "1.1.1.1" });
    expect(getClientIp(headers, 0)).toBe("unknown");
  });
});

describe("readTrustedProxyHops", () => {
  it("defaults to 1 and rejects invalid values", () => {
    expect(readTrustedProxyHops({})).toBe(1);
    expect(readTrustedProxyHops({ TRUST_PROXY_HOPS: "2" })).toBe(2);
    expect(readTrustedProxyHops({ TRUST_PROXY_HOPS: "0" })).toBe(0);
    expect(readTrustedProxyHops({ TRUST_PROXY_HOPS: "-1" })).toBe(1);
    expect(readTrustedProxyHops({ TRUST_PROXY_HOPS: "abc" })).toBe(1);
  });
});
