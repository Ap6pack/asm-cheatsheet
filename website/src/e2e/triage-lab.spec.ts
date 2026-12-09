import { test, expect, type Page } from "@playwright/test";
import { waitForHydration } from "./support";
// Correct answers come from the lab content the page renders
import lab from "../../../content/labs/triage-first-scan.json";

const URL = `/labs/${lab.slug}`;

/** Answer every question: all correct, or deliberately all wrong. */
async function answerAll(page: Page, correct: boolean) {
  for (const q of lab.questions) {
    const group = page.getByRole(q.type === "single" ? "radiogroup" : "group", {
      name: q.prompt,
    });
    const options = group.getByRole(q.type === "single" ? "radio" : "checkbox");
    if (correct) {
      for (const i of q.correct) await options.nth(i).click();
    } else {
      const wrong = q.options.findIndex((_, i) => !q.correct.includes(i));
      await options.nth(wrong).click();
    }
  }
  await page.getByRole("button", { name: "Submit triage" }).click();
}

test.describe("Triage labs", () => {
  test("a failed triage can be retried, and a pass marks the lab solved", async ({
    page,
  }) => {
    await page.goto(URL);
    await waitForHydration(page);
    const total = lab.questions.length;

    // Submit stays disabled until every question has an answer
    const submit = page.getByRole("button", { name: "Submit triage" });
    await expect(submit).toBeDisabled();

    await answerAll(page, false);
    await expect(page.getByRole("status")).toContainText(`You scored 0/${total}`);

    // Retrying clears the answers
    await page.getByRole("button", { name: "Try again" }).click();
    await expect(page.getByText(`0/${total} answered`)).toBeVisible();

    await answerAll(page, true);
    await expect(page.getByRole("status")).toContainText(
      `Triage complete — ${total}/${total}`
    );

    // The catalog shows it as solved (not "Replayed" — this isn't a replay)
    await page.goto("/labs");
    await waitForHydration(page);
    const card = page
      .locator("a, article, li, div")
      .filter({ has: page.getByRole("link", { name: new RegExp(lab.title) }) })
      .filter({ hasText: "Solved" })
      .first();
    await expect(card).toBeVisible();
  });
});
