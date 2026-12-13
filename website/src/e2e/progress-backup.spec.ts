import { test, expect } from "@playwright/test";
import { acceptAuthorization, waitForHydration } from "./support";

test("progress synchronizes across tabs and a downloaded backup restores it", async ({
  page, context,
}) => {
  await page.goto("/learn/module-1");
  const other = await context.newPage();
  await other.goto("/learn/module-1");
  await Promise.all([waitForHydration(page), waitForHydration(other)]);
  await page.getByRole("checkbox").first().click();
  await expect(other.getByRole("checkbox").first()).toBeChecked();
  await other.goto("/");
  await waitForHydration(other);
  const download = other.waitForEvent("download");
  await other.getByRole("button", { name: "Export progress" }).click();
  const backup = await download;
  await page.getByRole("checkbox").first().click();
  await expect(page.getByRole("checkbox").first()).not.toBeChecked();
  await other.locator('input[type="file"]').setInputFiles(await backup.path());
  await expect(other.getByText(/Backup merged/)).toBeVisible();
  await expect(page.getByRole("checkbox").first()).toBeChecked();
  await page.reload();
  await expect(page.getByRole("checkbox").first()).toBeChecked();
});

test("mobile navigation supports keyboard dismissal and workflow resume", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto("/workflows/new-domain-assessment");
  await acceptAuthorization(page);
  const toggle = page.getByRole("button", { name: "Toggle menu" });
  await toggle.click();
  await expect(page.getByRole("button", { name: "Close menu" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(toggle).toBeFocused();
  await page.getByRole("button", { name: "Next Step" }).click();
  await page.reload();
  await waitForHydration(page);
  const current = page.getByRole("tab", { selected: true });
  await expect(current).toHaveText("2");
  await current.focus();
  await page.keyboard.press("ArrowRight");
  await expect(current).toHaveText("3");
  await expect(current).toBeFocused();
  await expect(page.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "20");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});
