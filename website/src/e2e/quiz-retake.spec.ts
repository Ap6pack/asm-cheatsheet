import { test, expect, type Page } from "@playwright/test";
import { waitForHydration } from "./support";
// Answers come from the same content the site renders, so adding or
// reordering questions doesn't break this test.
import quiz from "../../../content/quizzes/module-1.json";

/** The quiz's result message (the page has other status regions). */
function quizResult(page: Page) {
  return page.getByRole("status").filter({ hasText: /You (scored|passed)/ });
}

async function answerAll(page: Page, pick: (correctIndex: number) => number) {
  const groups = page.getByRole("radiogroup");
  await expect(groups).toHaveCount(quiz.questions.length);
  for (const [i, q] of quiz.questions.entries()) {
    await groups.nth(i).getByRole("radio").nth(pick(q.correctIndex)).click();
  }
  await page.getByRole("button", { name: /Submit Answers/ }).click();
}

test.describe("Quiz retake", () => {
  test("fail, retake, pass — and the pass survives a reload", async ({ page }) => {
    await page.goto("/learn/module-1");
    await waitForHydration(page);

    // Every answer wrong
    await answerAll(page, (correct) => (correct + 1) % 4);
    await expect(quizResult(page)).toContainText(
      `0/${quiz.questions.length}`
    );
    await expect(page.getByText("Passed", { exact: true })).toHaveCount(0);

    // Retake with every answer right
    await page.getByRole("button", { name: /Retake Quiz/ }).click();
    await answerAll(page, (correct) => correct);
    await expect(quizResult(page)).toContainText(
      `You passed with ${quiz.questions.length}/${quiz.questions.length}`
    );

    // The pass is recorded, so the badge is there after a reload
    await page.reload();
    await waitForHydration(page);
    await expect(page.getByText("Passed", { exact: true })).toBeVisible();
    // Best attempt kept with its own total, across both attempts
    const n = quiz.questions.length;
    await expect(
      page.getByText(`Best score: ${n}/${n} (2 attempts)`, { exact: false })
    ).toBeVisible();
  });
});
