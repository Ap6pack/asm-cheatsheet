import { test, expect } from "@playwright/test";
import { getGameLevels } from "../lib/content/loader";
import { waitForHydration } from "./support";

test.describe("Shadow Hunt", () => {
  test("clicking the map always responds, on a phone too", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/play/lights-on");
    await waitForHydration(page);
    await page.getByRole("radio", { name: /type/i }).check({ force: true });
    await page.getByRole("button", { name: "Start hunting" }).click();

    const map = page.getByRole("group", { name: "Attack surface map" });
    await map.getByText("?", { exact: true }).first().click();
    const hint = page.getByText(/Each \? on the map is a host you haven't found yet/);
    await expect(hint).toBeInViewport({ ratio: 1 });

    const prompt = page.getByRole("textbox", { name: "Command" });
    await prompt.fill("subfinder -d bramblebean.example");
    await prompt.press("Enter");
    await map.getByRole("button", { name: /^jenkins/ }).click();
    await expect(page.getByRole("heading", { name: "jenkins.bramblebean.example" })).toBeInViewport({ ratio: 1 });
    await expect(page.getByText("You'll learn more as you investigate it.")).toBeVisible();
  });

  test("win level 1 on the real Linux machine, then go back", async ({ page }) => {
    test.setTimeout(150_000);
    await page.goto("/play/lights-on");
    await waitForHydration(page);
    await page.getByRole("button", { name: "Start hunting" }).click();
    await page.getByRole("button", { name: "Start real Linux" }).click();

    const screen = page.getByTestId("linux-terminal").locator(".xterm-rows");
    await expect(screen).toContainText("analyst@asm-lab", { timeout: 60_000 });
    // Loops and other programs are beyond the built-in terminal.
    await page.keyboard.type("for i in 1 2; do echo real-$((i * 21)); done && cat asset-register.csv\n");
    await expect(screen).toContainText("real-42");
    await expect(page.getByRole("heading", { name: "Objectives 1/3" })).toBeVisible();
    await page.keyboard.type("subfinder -d bramblebean.example -silent -o subs.txt\n");

    const result = page.getByRole("dialog", { name: "Level complete!" });
    await expect(result).toBeVisible({ timeout: 60_000 });
    await expect(result.getByLabel("3 of 3 stars")).toBeVisible();
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Use the built-in terminal" }).click();
    await expect(page.getByRole("textbox", { name: "Command" })).toBeVisible();
  });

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

  test("a newcomer can win levels 1 and 2 with the guide, without typing", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/play/lights-on");
    await waitForHydration(page);
    const start = page.getByRole("button", { name: "Start hunting" });
    await expect(page.getByRole("radio", { name: /Guide me/ })).toBeChecked();
    await start.click();

    const guide = page.getByRole("region", { name: /Your next move/ });
    await expect(guide).toContainText("Read the client's asset register");
    await guide.getByRole("button", { name: /find subdomains/i }).click();
    await expect(guide).toContainText("Not subfinder this time.");
    await guide.getByRole("button", { name: /open a file/i }).click();
    await guide.getByRole("button", { name: "Run it" }).click();
    await expect(guide.getByLabel("Output of the last command")).toContainText("hostname,owner");
    await guide.getByRole("button", { name: /find subdomains/i }).click();
    await guide.getByRole("button", { name: "Run it" }).click();

    // The wrong guess cost nothing.
    const result = page.getByRole("dialog", { name: "Level complete!" });
    await expect(result.getByLabel("3 of 3 stars")).toBeVisible();
    await result.getByRole("link", { name: /Next: Who's Home/ }).click();
    await expect(page).toHaveURL(/whos-home$/);

    // The choice carries over to the next level, where hosts need judging.
    await start.click();
    await guide.getByRole("button", { name: /probe hosts/i }).click();
    await guide.getByRole("button", { name: "Run it" }).click();
    const decide = page.getByRole("region", { name: /You decide/ });
    await expect(decide).toContainText("staging-api.bramblebean.example");
    await decide.getByRole("button", { name: "Report finding" }).click();
    const decided = page.getByRole("region", { name: /Your decision/ });
    await expect(decided).toContainText("Right call");
    await decided.getByRole("button", { name: "Continue" }).click();
    await expect(decide).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);

    // Turning the guide off leaves the terminal on its own, and is remembered.
    await page.getByRole("button", { name: "Guide on" }).click();
    await expect(decide).toHaveCount(0);
    await page.reload();
    await expect(page.getByRole("radio", { name: /I'll type/ })).toBeChecked();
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
