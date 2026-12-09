import { test, expect } from "@playwright/test";
import { acceptAuthorization, waitForHydration } from "./support";

const WORKFLOW = "/workflows/new-domain-assessment";

test.describe("Workflow completion", () => {
  test("stepping through to the end completes it, and that survives a reload", async ({
    page,
  }) => {
    await page.goto(WORKFLOW);
    await acceptAuthorization(page);
    await waitForHydration(page);

    const runner = page.getByRole("region", { name: /Workflow:/ });
    await expect(runner.getByText("0% complete", { exact: true })).toBeVisible();

    // Advance until the final step offers "Complete Workflow"
    const complete = runner.getByRole("button", { name: /Complete Workflow/ });
    for (let i = 0; i < 20 && !(await complete.isVisible()); i++) {
      await runner.getByRole("button", { name: /Next Step/ }).click();
    }
    await complete.click();
    await expect(runner.getByText("100% complete", { exact: true })).toBeVisible();

    // Completion is persisted
    await page.reload();
    await waitForHydration(page);
    await expect(
      page.getByRole("region", { name: /Workflow:/ }).getByText("100% complete", { exact: true })
    ).toBeVisible();
  });
});
