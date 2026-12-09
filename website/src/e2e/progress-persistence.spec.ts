import { test, expect } from "@playwright/test";
import { waitForHydration } from "./support";

test.describe("Progress persistence", () => {
  test("success criteria stay checked (and unchecked) across reloads", async ({
    page,
  }) => {
    await page.goto("/learn/module-1");
    await waitForHydration(page);

    const firstCriterion = () => page.getByRole("checkbox").first();
    await expect(firstCriterion()).toHaveAttribute("data-state", "unchecked");

    await firstCriterion().click();
    await expect(firstCriterion()).toHaveAttribute("data-state", "checked");

    // Progress lives in localStorage, so it must survive a reload
    await page.reload();
    await waitForHydration(page);
    await expect(firstCriterion()).toHaveAttribute("data-state", "checked");

    // Unchecking is persisted too
    await firstCriterion().click();
    await expect(firstCriterion()).toHaveAttribute("data-state", "unchecked");
    await page.reload();
    await waitForHydration(page);
    await expect(firstCriterion()).toHaveAttribute("data-state", "unchecked");
  });
});
