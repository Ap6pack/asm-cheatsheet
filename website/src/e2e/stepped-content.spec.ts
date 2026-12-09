import { test, expect, type Page } from "@playwright/test";

/** Seed persisted stores before the app loads (zustand persist format). */
async function seedStorage(page: Page, progress?: Record<string, unknown>) {
  await page.addInitScript((seededProgress) => {
    localStorage.setItem(
      "asm-preferences",
      JSON.stringify({ state: { hasAcknowledgedDisclaimer: true }, version: 0 })
    );
    if (seededProgress) {
      localStorage.setItem(
        "asm-progress",
        JSON.stringify({ state: seededProgress, version: 0 })
      );
    }
  }, progress);
}

test.describe("Workflow and scenario steps", () => {
  test("a step whose heredoc contains markdown headings shows its code", async ({
    page,
  }) => {
    await seedStorage(page);
    await page.goto("/workflows/new-domain-assessment");
    await page.getByRole("tab", { name: "5" }).click();
    await expect(
      page.getByRole("heading", { name: "Analysis and Reporting" })
    ).toBeVisible();
    // The report template is written through a heredoc; its headings are
    // code, not steps, and the code block renders once
    const code = page.locator("pre code");
    await expect(code).toHaveCount(1);
    await expect(code).toContainText("## Key Findings");
  });

  test("a workflow shows its intro, output and linked prerequisites", async ({
    page,
  }) => {
    await seedStorage(page);
    await page.goto("/workflows/subdomain-takeover-sweep");
    await expect(
      page.getByText(/Every command here was run end to end/)
    ).toBeVisible();
    await expect(page.getByText("Output:", { exact: true })).toBeVisible();
    // The markdown link renders as a link, not as raw [text](url)
    await expect(
      page.getByRole("link", { name: "Modern ASM Toolchain" })
    ).toHaveAttribute("href", /content\/tools\/modern_tools\.md$/);
    await expect(page.getByText("](../tools")).toHaveCount(0);
  });

  test("a scenario lists only its real phases", async ({ page }) => {
    await seedStorage(page, {
      scenarioProgress: {
        "scenario-2": {
          currentPhase: 0,
          completedPhases: [],
          startedAt: "2026-01-01T00:00:00.000Z",
        },
      },
    });
    await page.goto("/scenarios/ma-due-diligence");
    await expect(page.getByRole("tab")).toHaveCount(3);
    await expect(page.getByText("Phase 1 of 3", { exact: true })).toBeVisible();
  });

  test("saved progress past the last phase still shows a phase", async ({
    page,
  }) => {
    // Saved while the phase list was mis-parsed into 12 phases
    await seedStorage(page, {
      scenarioProgress: {
        "scenario-2": {
          currentPhase: 7,
          completedPhases: [0, 1, 2, 3, 4, 5, 6],
          startedAt: "2026-01-01T00:00:00.000Z",
        },
      },
    });
    await page.goto("/scenarios/ma-due-diligence");
    await expect(page.getByText("Phase 3 of 3", { exact: true })).toBeVisible();
    await expect(page.getByText("100% complete", { exact: true })).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Comprehensive Security Assessment" })
    ).toBeVisible();
  });
});
