import { expect, type Page } from "@playwright/test";

/**
 * Wait until React has hydrated the page, so clicks reach their handlers.
 *
 * ThemeProvider applies the theme class to <html> in an effect that runs at
 * the hydration commit. It wraps the whole app, so by then every component's
 * event handlers are attached. Persisted state (localStorage) is restored one
 * render later, so assert restored values with auto-waiting expectations.
 */
export async function waitForHydration(page: Page) {
  await expect(page.locator("html")).toHaveClass(/\b(dark|light)\b/);
}

/** Accept the authorization disclaimer shown on workflow and scenario pages. */
export async function acceptAuthorization(page: Page) {
  const gate = page.getByRole("dialog", { name: /Authorization Required/ });
  await expect(gate).toBeVisible();
  await gate.getByRole("button", { name: /I Understand/ }).click();
  await expect(gate).toBeHidden();
}
