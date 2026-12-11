import { test, expect } from "@playwright/test";

// The flagship lab ships the Break-the-Chain challenge and opens in Defend mode.
const FLAGSHIP = "/labs/frontier-lab-agent-intrusion-2026-07";

test.describe("Labs", () => {
  test("/labs catalog lists incident replays", async ({ page }) => {
    await page.goto("/labs");
    await expect(page.getByRole("heading", { name: /^Labs$/ })).toBeVisible();
    await expect(page.locator("a[href^='/labs/']").first()).toBeVisible();
  });

  test("flagship opens in Defend mode with controls", async ({ page }) => {
    await page.goto(FLAGSHIP);
    await expect(
      page.getByRole("heading", { name: /Break the Chain/i })
    ).toBeVisible();
    // Defensive controls and the run button are present
    await expect(
      page.getByText("Isolate the evaluation sandbox")
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: /Run intrusion/i })
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: /Defensive lessons/i })
    ).toBeVisible();
  });

  test("deploying the top control contains the intrusion at the source", async ({
    page,
  }) => {
    await page.goto(FLAGSHIP);

    // Isolating the eval sandbox is the highest-leverage single control
    await page.getByText("Isolate the evaluation sandbox").click();
    await page.getByRole("button", { name: /Run intrusion/i }).click();

    // The result card resolves to an A+ containment
    await expect(page.getByText(/Contained at the source/i)).toBeVisible({
      timeout: 10000,
    });
  });

  test("a result can be shared, and the shared link lands on its result page", async ({
    page,
  }) => {
    await page.goto(FLAGSHIP);
    await page.getByText("Isolate the evaluation sandbox").click();
    await page.getByRole("button", { name: /Run intrusion/i }).click();
    await expect(page.getByText(/Contained at the source/i)).toBeVisible({
      timeout: 10000,
    });

    await expect(page.getByText("Share your result")).toBeVisible();
    const x = page.getByRole("link", { name: "X", exact: true });
    const href = await x.getAttribute("href");
    const shared = new URL(new URL(href!).searchParams.get("url")!);
    expect(shared.pathname).toBe(`${FLAGSHIP}/result/a-plus`);

    // The shared page previews as itself: its own og:url and image, and no
    // canonical link (LinkedIn follows one and previews the target instead)
    await page.goto(shared.pathname);
    await expect(page.locator('link[rel="canonical"]')).toHaveCount(0);
    await expect(page.locator('meta[property="og:url"]')).toHaveAttribute(
      "content",
      new RegExp(`${FLAGSHIP}/result/a-plus$`)
    );
    await expect(page.locator('meta[property="og:image"]')).toHaveAttribute(
      "content",
      /\/og\/results\/frontier-lab-agent-intrusion-2026-07\/a-plus\.png$/
    );

    // The shared page shows the grade and leads back into the lab
    await expect(
      page.getByRole("heading", { name: /Contained at the source/i })
    ).toBeVisible();
    await page.getByRole("link", { name: /Try to break the chain/i }).click();
    await expect(page).toHaveURL(new RegExp(`${FLAGSHIP}$`));
  });

  test("Watch mode shows the timeline replay and reaches completion", async ({
    page,
  }) => {
    await page.goto(FLAGSHIP);
    await page.getByRole("tab", { name: /Watch/i }).click();

    await expect(
      page.getByText("Attack chain across trust boundaries")
    ).toBeVisible();
    await expect(page.getByText("Phase activity")).toBeVisible();

    const slider = page.getByRole("slider", { name: /Timeline scrubber/i });
    await expect(slider).toBeVisible();
    await slider.focus();
    await slider.press("End");
    await expect(page.getByText(/Replay complete/i)).toBeVisible();
  });

  test("playback that reaches the end offers Replay, which restarts it", async ({
    page,
  }) => {
    await page.goto(FLAGSHIP);
    await page.getByRole("tab", { name: /Watch/i }).click();

    // Park the playhead just short of the end, then let playback finish
    const slider = page.getByRole("slider", { name: /Timeline scrubber/i });
    await slider.focus();
    await slider.press("End");
    await slider.press("PageDown");
    const playButton = page.getByRole("button", { name: /(Play|Pause) replay/ });
    await playButton.click();

    await expect(page.getByText(/Replay complete/i)).toBeVisible({
      timeout: 15_000,
    });
    await expect(playButton).toHaveText(/Replay/);
    await expect(playButton).toHaveAttribute("aria-label", "Play replay");

    // Replay starts over from the beginning and plays
    await playButton.click();
    await expect(playButton).toHaveAttribute("aria-label", "Pause replay");
    await expect
      .poll(async () => Number(await slider.inputValue()))
      .toBeGreaterThan(0);
    expect(Number(await slider.inputValue())).toBeLessThan(500);
  });
});
