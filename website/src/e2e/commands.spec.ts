import { test, expect } from "@playwright/test";

test.describe("Commands page", () => {
  test("copies one command, without its trailing note", async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.goto("/commands");
    await page.getByLabel("Search commands").fill("all formats");
    await page.getByRole("button", { name: "Copy: nmap -oA scan_results target.com" }).click();
    await expect(page.getByRole("button", { name: "Copied" })).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("nmap -oA scan_results target.com");
  });

  test("the example search finds commands", async ({ page }) => {
    await page.goto("/commands");
    const search = page.getByLabel("Search commands");
    const example = (await search.getAttribute("placeholder"))!.split("e.g. ")[1];
    await search.fill(example);
    await expect(page.getByRole("heading", { name: "Nmap" })).toBeVisible();
  });

  test("a search shows only the matching commands, and keeps warnings", async ({ page }) => {
    await page.goto("/commands");
    await page.getByLabel("Search commands").fill("http-enum");
    await expect(page.getByText(/^1 of \d+ commands$/)).toBeVisible();
    await expect(page.getByText(/ensure you have written authorization/)).toBeVisible();
  });

  test("a task shows where to start and leads to the next one", async ({ page }) => {
    await page.goto("/commands");
    const ports = page.getByRole("button", { name: "Check for open ports" });
    await ports.click();
    await expect(ports).toHaveAttribute("aria-expanded", "true");
    await expect(page.getByRole("button", { name: "Copy: nmap --top-ports 1000 target.com" }).first()).toBeVisible();
    await page.getByRole("button", { name: "Next: Take screenshots" }).click();
    await expect(page.getByRole("heading", { name: "Take screenshots" })).toBeFocused();
    await page.getByRole("button", { name: "All Screenshots commands" }).click();
    await expect(page.getByRole("heading", { name: "All commands" })).toBeInViewport();
    await expect(page.getByRole("heading", { name: "GoWitness" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Nmap" })).toHaveCount(0);
  });

  test("a search in plain words suggests the task", async ({ page }) => {
    await page.goto("/commands");
    await page.getByLabel("Search commands").fill("how do I check for open ports");
    await page.getByRole("button", { name: "Check for open ports" }).last().click();
    await expect(page.getByRole("heading", { name: "Check for open ports" })).toBeInViewport();
  });

  test("fits a phone screen and shows no raw backticks", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 700 });
    await page.goto("/commands");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    await expect(page.locator("code", { hasText: /^-active$/ })).toBeVisible();
    expect(await page.locator("main").innerText()).not.toContain("`");
  });
});
