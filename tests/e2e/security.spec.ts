import { expect, test } from "@playwright/test";

test("pages send security headers and run without Content-Security-Policy violations", async ({
  page,
}) => {
  const violations: string[] = [];
  page.on("console", (msg) => {
    if (/Content Security Policy|Refused to (apply|load|execute)/i.test(msg.text())) {
      violations.push(msg.text());
    }
  });

  const response = await page.goto("/");
  const headers = response?.headers() ?? {};
  expect(headers["content-security-policy"]).toContain("'strict-dynamic'");
  expect(headers["x-frame-options"]).toBe("DENY");
  expect(headers["x-content-type-options"]).toBe("nosniff");
  expect(headers["cross-origin-opener-policy"]).toBe("same-origin");
  expect(headers["x-permitted-cross-domain-policies"]).toBe("none");
  expect(headers["origin-agent-cluster"]).toBe("?1");
  expect(headers["x-powered-by"]).toBeUndefined();

  await page.getByRole("button", { name: /commission plan/i }).click();
  await expect(page.getByRole("heading", { name: /devil's advocate notes/i })).toBeVisible({
    timeout: 30_000,
  });
  await page.goto("/about");
  expect(violations).toEqual([]);
});

test("the API rejects cross-site and non-JSON requests", async ({ request }) => {
  const crossSite = await request.post("/api/plan", {
    headers: { "content-type": "application/json", origin: "https://evil.example" },
    data: {},
  });
  expect(crossSite.status()).toBe(403);
  const notJson = await request.post("/api/plan", {
    headers: { "content-type": "text/plain" },
    data: "{}",
  });
  expect(notJson.status()).toBe(415);
});
