import { test, expect } from "@playwright/test";
import { waitForHydration } from "./support";

test.describe("Bookmarks", () => {
  test("bookmark a tool, find it on the homepage, then remove it", async ({
    page,
  }) => {
    await page.goto("/tools/amass");
    // The bookmark button only renders once persisted state is readable
    await page.getByRole("button", { name: "Add bookmark" }).click();
    await expect(
      page.getByRole("button", { name: "Remove bookmark" })
    ).toBeVisible();

    // The homepage lists it, linking back to the tool
    await page.goto("/");
    await waitForHydration(page);
    await expect(page.getByText("Bookmarks (1)")).toBeVisible();
    const entry = page.getByRole("listitem").filter({
      has: page.getByRole("button", { name: "Remove bookmark" }),
    });
    await expect(entry.getByRole("link", { name: /Amass/ })).toHaveAttribute(
      "href",
      "/tools/amass"
    );

    // Removing it clears the list, and stays removed after a reload
    await entry.getByRole("button", { name: "Remove bookmark" }).click();
    await expect(page.getByText("Bookmarks (1)")).toBeHidden();
    await page.reload();
    await waitForHydration(page);
    await expect(page.getByText(/^Bookmarks \(\d+\)$/)).toHaveCount(0);

    // And the tool page agrees
    await page.goto("/tools/amass");
    await expect(
      page.getByRole("button", { name: "Add bookmark" })
    ).toBeVisible();
  });
});
