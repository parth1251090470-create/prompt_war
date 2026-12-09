import { expect, test } from "@playwright/test";

test("planner flow in demo mode renders all three outputs and Devil's Advocate send-back", async ({
  page,
}) => {
  const consoleErrors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") {
      consoleErrors.push(msg.text());
    }
  });

  await page.goto("/");

  await expect(page.getByRole("heading", { level: 1 })).toContainText("trio");

  await page.selectOption("#event-type-select", "Custom");
  await page.fill("#custom-event-type", "Pondside Jazz Evening");
  await page.selectOption("#event-currency", "INR");
  await page.fill("#event-budget", "180000");
  await page.fill("#event-guests", "90");

  await page.getByRole("button", { name: /commission plan/i }).click();

  // Wait for all 3 output sections + Devil's Advocate panel
  await expect(page.getByRole("heading", { name: /schedule timeline/i })).toBeVisible({
    timeout: 20_000,
  });
  await expect(page.getByRole("heading", { name: /budget allocation/i })).toBeVisible();
  await expect(page.getByRole("heading", { name: /operations checklist/i })).toBeVisible();
  await expect(page.getByRole("heading", { name: /devil's advocate notes/i })).toBeVisible();

  // Verify Demo mode badge and Revision 1 send-back trail
  await expect(page.getByText("Demo mode")).toBeVisible();
  await expect(page.getByText(/Revision 1 — Sent back to Workhorse/i)).toBeVisible();

  // Verify no CSP or runtime console errors occurred on the production build
  expect(consoleErrors).toEqual([]);
});
