import { expect, test, type Page } from "@playwright/test";

/** Smallest comfortable touch target (WCAG 2.5.5, Apple and Material guidelines). */
const MIN_TARGET_PX = 44;

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

/** Controls smaller than MIN_TARGET_PX in either direction, described for the report. */
async function smallTargets(page: Page): Promise<string[]> {
  return page.evaluate((min) => {
    const controls = document.querySelectorAll<HTMLElement>(
      "button, select, textarea, input:not([type=checkbox]):not([type=hidden]), label:has(input[type=checkbox])"
    );
    return Array.from(controls)
      .filter((el) => el.offsetParent !== null && !el.closest(".sr-only"))
      .map((el) => ({ el, box: el.getBoundingClientRect() }))
      .filter(({ box }) => box.height < min - 0.5 || box.width < min - 0.5)
      .map(
        ({ el, box }) =>
          `${el.tagName.toLowerCase()} "${(el.textContent || el.getAttribute("aria-label") || el.id).trim().slice(0, 30)}" ${Math.round(box.width)}x${Math.round(box.height)}`
      );
  }, MIN_TARGET_PX);
}

test("every control is a comfortable touch target on a phone", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  expect(await smallTargets(page), "brief form").toEqual([]);

  await page.getByRole("button", { name: /commission plan/i }).tap();
  await expect(page.getByRole("heading", { name: /devil's advocate notes/i })).toBeVisible({
    timeout: 30_000,
  });
  expect(await smallTargets(page), "finished plan").toEqual([]);
});
