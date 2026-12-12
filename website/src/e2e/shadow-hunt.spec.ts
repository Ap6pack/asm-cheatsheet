import { test, expect } from "@playwright/test";
import { waitForHydration } from "./support";

test.describe("Shadow Hunt", () => {
  test("play level 1, light up the map and unlock level 2", async ({ page }) => {
    await page.goto("/play/lights-on");
    await waitForHydration(page);

    const briefing = page.getByRole("dialog", { name: /Level 1: Lights On/ });
    await expect(briefing).toBeVisible();
    await briefing.getByRole("button", { name: "Start hunting" }).click();

    const prompt = page.getByRole("textbox", { name: "Command" });
    await prompt.fill("cat asset-register.csv");
    await prompt.press("Enter");
    await expect(page.getByRole("log", { name: "Terminal output" })).toContainText("hostname,owner");

    await prompt.fill("subfinder -d bramblebean.example -silent -o subs.txt");
    await prompt.press("Enter");

    // Hosts appear on the map once revealed. (The results dialog is already
    // open and hides the page from the accessibility tree, so no role query.)
    await expect(page.locator('svg [aria-label^="staging-api.bramblebean.example, shadow asset"]')).toBeVisible();

    const result = page.getByRole("dialog", { name: "Level complete!" });
    await expect(result).toBeVisible();
    await expect(result.getByLabel("3 of 3 stars")).toBeVisible();
    await result.getByRole("link", { name: /Next: Who's Home/ }).click();

    await expect(page).toHaveURL(/\/play\/whos-home$/);
    await expect(page.getByRole("dialog", { name: /Level 2: Who's Home/ })).toBeVisible();

    // Progress persists on the campaign hub
    await page.goto("/play");
    await waitForHydration(page);
    // First Light, Shadow Spotter and Under Par
    await expect(page.getByRole("heading", { name: "Badges 3/47" })).toBeVisible();
  });

  test("a locked level points back to the one before it", async ({ page }) => {
    await page.goto("/play/knock-knock");
    await waitForHydration(page);
    await expect(page.getByRole("heading", { name: "Level 4 is locked" })).toBeVisible();
  });
});
