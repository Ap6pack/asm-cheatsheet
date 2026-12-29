import { readFile } from "node:fs/promises";
import { test, expect, type Page } from "@playwright/test";
import { waitForHydration } from "./support";
import lab from "../../../content/labs/triage-prioritize-findings.json";

const URL = `/labs/${lab.slug}`;
const LABELS = { now: "Fix now", next: "Fix next", backlog: "Backlog", "leave-out": "Leave out" };

async function pass(page: Page) {
  for (const q of lab.questions) {
    const single = q.type === "single";
    const group = page.getByRole(single ? "radiogroup" : "group", { name: q.prompt });
    for (const i of q.correct) {
      await group.getByRole(single ? "radio" : "checkbox").nth(i).click();
    }
  }
  await page.getByRole("button", { name: "Submit triage" }).click();
}

async function writeExample(page: Page) {
  for (const f of lab.report.findings) {
    await page
      .getByRole("group", { name: f.title, exact: true })
      .getByRole("radio", { name: LABELS[f.example.priority as keyof typeof LABELS] })
      .check();
    if (!("fix" in f.example)) continue;
    await page.getByLabel(`Why it matters: ${f.title}`).fill(f.example.why);
    await page.getByLabel(`What to do: ${f.title}`).fill(f.example.fix!);
  }
  await page.getByLabel("Summary for your manager").fill(lab.report.exampleSummary);
}

test("a passed triage lab becomes a report that survives a reload and exports", async ({ page }) => {
  await page.goto(URL);
  await waitForHydration(page);
  const heading = page.getByRole("heading", { name: "Write the report" });
  await expect(heading).toBeHidden();

  await pass(page);
  await expect(heading).toBeVisible();
  await expect(page.getByText("Left to do before you can export")).toBeVisible();
  await expect(page.getByRole("button", { name: "Download as Markdown" })).toBeHidden();

  await writeExample(page);
  await page.getByRole("button", { name: "Move up: SQL injection" }).click();

  await page.reload();
  await waitForHydration(page);
  const sheet = page.getByRole("article", { name: "Your report" });
  await expect(sheet).toContainText(lab.report.exampleSummary);
  await expect(sheet).toContainText("is a fictional company");
  await expect(sheet.locator("li").first()).toContainText("SQL injection");

  const [file] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Download as Markdown" }).click(),
  ]);
  expect(file.suggestedFilename()).toBe(`findings-report-${lab.slug}.md`);
  const text = await readFile(await file.path(), "utf8");
  expect(text).toContain("### 1. SQL injection");
  expect(text).toContain("these findings are invented");

  await page.getByRole("button", { name: "Compare with an example" }).click();
  await expect(page.getByText("One way to call it")).toBeVisible();

  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Start over" }).click();
  await expect(sheet).toBeHidden();
  await expect(page.getByText("Decide on 9 more findings")).toBeVisible();
});

test("printing shows the report and nothing else", async ({ page }) => {
  await page.addInitScript(() => {
    // Stand in for the print dialog, which would block the test.
    window.print = () => {};
  });
  await page.goto(URL);
  await waitForHydration(page);
  await pass(page);
  await writeExample(page);

  await page.getByRole("button", { name: "Print or save as PDF" }).click();
  await page.emulateMedia({ media: "print" });
  await expect(page.getByRole("article", { name: "Your report" })).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toBeHidden();
  await expect(page.getByRole("heading", { name: "Write the report" })).toBeHidden();
  await expect(page.getByRole("button", { name: "Copy", exact: true })).toBeHidden();

  await page.evaluate(() => window.dispatchEvent(new Event("afterprint")));
  await page.emulateMedia({ media: "screen" });
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
});
