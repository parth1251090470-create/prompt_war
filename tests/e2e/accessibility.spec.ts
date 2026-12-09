import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

/** WCAG 2.2 A and AA rules, plus axe's best-practice checks. */
const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"];

async function expectNoViolations(page: Page, context: string) {
  const results = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
  const summary = results.violations.map(
    (v) => `${v.id} (${v.impact}): ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`
  );
  expect(summary, `${context} has accessibility violations`).toEqual([]);
}

test.describe("accessibility", () => {
  test.beforeEach(async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
  });

  test("brief form passes axe, including validation errors", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expectNoViolations(page, "Brief form");

    await page.getByLabel("Guests", { exact: true }).fill("0");
    await page.getByRole("button", { name: /commission plan/i }).click();
    await expect(page.getByRole("alert").first()).toBeVisible();
    await expect(page.getByLabel("Guests", { exact: true })).toHaveAttribute(
      "aria-invalid",
      "true"
    );
    await expectNoViolations(page, "Brief form with errors");
  });

  test("finished plan passes axe", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: /commission plan/i }).click();
    await expect(page.getByRole("heading", { name: /devil's advocate notes/i })).toBeVisible({
      timeout: 30_000,
    });
    await page.getByText(/execution trail/i).click();
    await expectNoViolations(page, "Finished plan");
  });

  test("about page passes axe", async ({ page }) => {
    await page.goto("/about");
    await expectNoViolations(page, "About page");
  });

  test("the planner works with the keyboard alone", async ({ page }) => {
    await page.goto("/");
    await page.keyboard.press("Tab");
    await expect(page.getByRole("link", { name: /skip to/i })).toBeFocused();
    await page.getByRole("button", { name: /commission plan/i }).focus();
    await page.keyboard.press("Enter");
    // Focus moves to the results so screen reader users hear where they are.
    await expect(page.getByRole("heading", { level: 1, name: /your event plan/i })).toBeFocused();
    await expect(page.getByRole("heading", { name: /schedule timeline/i })).toBeVisible({
      timeout: 30_000,
    });

    // "Plan another event" brings focus back to the top of the form.
    await page.getByRole("button", { name: /plan another event/i }).click();
    await expect(page.getByRole("heading", { level: 1, name: /plan any event/i })).toBeFocused();
  });

  test("brief form and plan pass axe on a phone-sized screen", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    await expectNoViolations(page, "Brief form (mobile)");
    await page.getByRole("button", { name: /commission plan/i }).click();
    await expect(page.getByRole("heading", { name: /devil's advocate notes/i })).toBeVisible({
      timeout: 30_000,
    });
    await expectNoViolations(page, "Finished plan (mobile)");
  });
});
