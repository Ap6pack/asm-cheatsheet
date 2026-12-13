"use client";

import { useProgressStore, useBookmarksStore, useHydration } from "@/lib/stores";
import { ProgressOverview } from "./progress-overview";
import { BookmarksList } from "./bookmarks-list";

import type { ProgressCatalog } from "@/lib/stores/steps";

export function ConditionalProgress({ catalog }: { catalog: ProgressCatalog }) {
  const hydrated = useHydration();
  const { moduleStarted, workflowProgress, scenarioProgress } =
    useProgressStore();
  const { bookmarks } = useBookmarksStore();

  if (!hydrated) return null;

  const hasProgress =
    Object.values(moduleStarted).some(Boolean) ||
    Object.keys(workflowProgress).length > 0 ||
    Object.keys(scenarioProgress).length > 0;
  const hasBookmarks = bookmarks.length > 0;

  if (!hasProgress && !hasBookmarks) return null;

  return (
    <section className="space-y-6">
      <h2 className="text-xl font-semibold">Your Progress</h2>
      {hasProgress && (
        <ProgressOverview
          catalog={catalog}
        />
      )}
      {hasBookmarks && <BookmarksList />}
    </section>
  );
}
