import { test, expect } from "@playwright/test";
import { waitForHydration } from "./support";

test.describe("Offline mode", () => {
  test("cached pages still load offline, and unvisited pages get the offline fallback", async ({
    page,
    context,
  }) => {
    await page.goto("/");
    await waitForHydration(page);

    // The service worker must register and take control of the page
    const controlled = await page.evaluate(async () => {
      if (!("serviceWorker" in navigator)) return "unsupported";
      const ready = await Promise.race([
        navigator.serviceWorker.ready.then(() => "ready"),
        new Promise<string>((r) => setTimeout(() => r("never registered"), 10_000)),
      ]);
      if (ready !== "ready") return ready;
      if (!navigator.serviceWorker.controller) {
        await new Promise<void>((r) =>
          navigator.serviceWorker.addEventListener("controllerchange", () => r(), {
            once: true,
          })
        );
      }
      return "controlled";
    });
    expect(controlled, "service worker state").toBe("controlled");

    // Visit a page while online so it's cached
    await page.goto("/learn");
    await waitForHydration(page);

    await context.setOffline(true);

    // A page visited before still loads from the cache
    await page.reload();
    await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
    await expect(page.getByText("You're offline")).toHaveCount(0);

    // A page never visited falls back to the offline page
    await page.goto("/workflows");
    await expect(page.getByRole("heading", { name: "You're offline" })).toBeVisible();

    await context.setOffline(false);
  });
});
