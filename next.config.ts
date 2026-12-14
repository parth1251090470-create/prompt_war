import path from "node:path";
import type { NextConfig } from "next";

// Page CSP is set per request in proxy.ts (it needs a fresh script nonce each time).
// API responses are JSON / SSE and never render, so they get a deny-all policy.
const ApiContentSecurityPolicy = "default-src 'none'; frame-ancestors 'none'";

/** Browser features the app never uses, switched off for this page and any embeds. */
const PermissionsPolicy = [
  "camera=()",
  "microphone=()",
  "geolocation=()",
  "payment=()",
  "usb=()",
  "serial=()",
  "bluetooth=()",
  "magnetometer=()",
  "gyroscope=()",
  "accelerometer=()",
  "browsing-topics=()",
].join(", ");

const nextConfig: NextConfig = {
  // Don't advertise the framework in an X-Powered-By header.
  poweredByHeader: false,
  // NEXT_DIST_DIR builds into another folder, e.g. to verify a production build while a
  // server is still running from .next. Defaults to .next.
  distDir: process.env.NEXT_DIST_DIR?.trim() || ".next",
  // `next dev` only serves its dev assets and HMR to `localhost`; on any other hostname
  // the page never hydrates and buttons do nothing. 127.0.0.1 is the same machine.
  allowedDevOrigins: ["127.0.0.1"],
  turbopack: {
    // This folder is the project root, even if a lockfile exists in a parent folder.
    root: path.resolve(__dirname),
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    return [
      {
        source: "/api/:path*",
        headers: [
          {
            key: "Content-Security-Policy",
            value: ApiContentSecurityPolicy,
          },
          // Plans are personal: never let a shared cache keep a response.
          { key: "Cache-Control", value: "no-store, no-transform" },
        ],
      },
      {
        source: "/(.*)",
        headers: [
          {
            key: "X-Frame-Options",
            value: "DENY",
          },
          {
            key: "Referrer-Policy",
            value: "strict-origin-when-cross-origin",
          },
          {
            key: "X-Content-Type-Options",
            value: "nosniff",
          },
          {
            key: "Permissions-Policy",
            value: PermissionsPolicy,
          },
          // HTTPS only for two years once a browser has seen the site over HTTPS
          // (browsers ignore this header on plain-HTTP localhost).
          {
            key: "Strict-Transport-Security",
            value: "max-age=63072000; includeSubDomains; preload",
          },
          // Isolate the page from windows it opens or is opened by, and keep other
          // sites from loading its resources.
          { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
          { key: "Cross-Origin-Resource-Policy", value: "same-origin" },
          { key: "X-DNS-Prefetch-Control", value: "off" },
          // No Flash/PDF cross-domain policy files, and a process of its own for the page.
          { key: "X-Permitted-Cross-Domain-Policies", value: "none" },
          { key: "Origin-Agent-Cluster", value: "?1" },
        ],
      },
    ];
  },
};

export default nextConfig;
