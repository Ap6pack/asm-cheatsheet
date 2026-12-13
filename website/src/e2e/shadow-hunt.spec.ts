import { test, expect } from "@playwright/test";
import { getGameLevels } from "../lib/content/loader";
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
    const breakdown = result.getByRole("region", { name: "Score breakdown" });
    await expect(breakdown.getByText("100%", { exact: true })).toBeVisible();
    await breakdown.locator("summary").click();
    await expect(breakdown.getByText("Star bonus")).toBeVisible();
    await expect(breakdown.getByText("+75", { exact: true })).toBeVisible();
    await result.getByRole("link", { name: /Next: Who's Home/ }).click();

    await expect(page).toHaveURL(/\/play\/whos-home$/);
    await expect(page.getByRole("dialog", { name: /Level 2: Who's Home/ })).toBeVisible();

    // Progress persists on the campaign hub
    await page.goto("/play");
    await waitForHydration(page);
    // First Light, Shadow Spotter and Under Par
    await expect(page.getByRole("heading", { name: /^Badges 3\/\d+$/ })).toBeVisible();
    await expect(page.getByText(/Best mastery 100%/)).toBeVisible();
  });

  test("a legacy perfect world receives its mastery badge once on mobile", async ({ page }) => {
    const levels = await getGameLevels();
    const world = levels.filter((item) => item.world === levels[0].world);
    await page.setViewportSize({ width: 360, height: 740 });
    await page.addInitScript((slugs) => {
      if (localStorage.getItem("asm-shadow-hunt")) return;
      const levels = Object.fromEntries(slugs.map((slug) => [slug, {
        xp: 100, stars: 3, commands: 2, completedAt: "2026-01-01T00:00:00.000Z",
      }]));
      localStorage.setItem("asm-shadow-hunt", JSON.stringify({ version: 0, state: { levels } }));
    }, world.map((item) => item.slug));
    await page.goto("/play");
    const expected = new RegExp(`^${world.length * 100 + 50} XP ·`);
    await expect(page.getByText(expected)).toBeVisible();
    await expect(page.getByText(/World mastered/)).toHaveCount(1);
    await expect(page.getByText(/Replay to measure mastery/)).toHaveCount(world.length);
    await page.getByText("How scoring works").click();
    await expect(page.getByText(/35 points for correct decisions/)).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
    await page.reload();
    await expect(page.getByText(expected)).toBeVisible();
  });

  test("a locked level points back to the one before it", async ({ page }) => {
    await page.goto("/play/knock-knock");
    await waitForHydration(page);
    await expect(page.getByRole("heading", { name: "Level 4 is locked" })).toBeVisible();
  });
});
