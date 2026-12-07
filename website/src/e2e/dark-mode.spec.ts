import { test, expect } from "@playwright/test";

// ThemeProvider applies the theme class to <html> in its mount effect. It
// wraps the whole app and React runs child effects before parent ones, so
// once the class is present the tree has hydrated and click handlers are
// attached — waiting for it is also what makes the clicks below reliable.

test.describe("Dark Mode", () => {
  test("defaults to the dark theme on a first visit", async ({ page }) => {
    await page.goto("/");

    const html = page.locator("html");
    await expect(html).toHaveClass(/\bdark\b/);
    await expect(html).not.toHaveClass(/\blight\b/);
  });

  test("theme toggle switches the theme and the choice survives a reload", async ({
    page,
  }) => {
    await page.goto("/");
    const html = page.locator("html");
    const toggle = page.getByRole("button", { name: /Toggle theme/i }).first();

    // Start from the hydrated default
    await expect(html).toHaveClass(/\bdark\b/);

    // Switch to Light — a real change from the default
    await toggle.click();
    await page.getByRole("menuitem", { name: /Light/i }).click();
    await expect(html).toHaveClass(/\blight\b/);
    await expect(html).not.toHaveClass(/\bdark\b/);

    // The preference is persisted, so it survives a reload
    await page.reload();
    await expect(html).toHaveClass(/\blight\b/);
    await expect(html).not.toHaveClass(/\bdark\b/);

    // And switching back works
    await toggle.click();
    await page.getByRole("menuitem", { name: /Dark/i }).click();
    await expect(html).toHaveClass(/\bdark\b/);
    await expect(html).not.toHaveClass(/\blight\b/);
  });
});
