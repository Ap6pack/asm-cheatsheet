import { test, expect, type Page } from "@playwright/test";

/**
 * Open the search dialog with Cmd+K.
 *
 * The Cmd+K listener is attached in a useEffect, so it only exists after
 * React hydrates. A keypress sent straight after page.goto() can land before
 * that and be silently dropped. Retry until the dialog is open — but only
 * press while it is closed, because the handler toggles: a blind retry could
 * close a dialog that had just opened.
 */
async function openSearch(page: Page) {
  const searchInput = page.getByPlaceholder(
    /Search commands, tools, modules/i
  );
  await expect(async () => {
    if (!(await searchInput.isVisible())) {
      await page.keyboard.press("Meta+k");
    }
    await expect(searchInput).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 15_000 });
  return searchInput;
}

test.describe("Search", () => {
  test("Cmd+K opens search dialog", async ({ page }) => {
    await page.goto("/");

    const searchInput = await openSearch(page);
    await expect(searchInput).toBeVisible();
  });

  test("typing in search filters results", async ({ page }) => {
    await page.goto("/");

    const searchInput = await openSearch(page);

    // Type a search query - wait for the search index to load first
    await searchInput.fill("nmap");

    // Wait for results to appear (search entries are fetched from /search-data.json)
    // Results should contain at least one item matching "nmap"
    await expect(page.locator("ul > li").first()).toBeVisible({
      timeout: 10000,
    });
  });

  test("Escape closes search dialog", async ({ page }) => {
    await page.goto("/");

    const searchInput = await openSearch(page);

    // Press Escape to close
    await page.keyboard.press("Escape");

    // The search input should no longer be visible
    await expect(searchInput).not.toBeVisible();
  });
});
