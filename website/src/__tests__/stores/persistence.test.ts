import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useProgressStore, useGameStore, useBookmarksStore } from "@/lib/stores";
import { exportProgress, importProgress } from "@/lib/stores/backup";
import { syncTabs } from "@/lib/stores/sync-tabs";
import { gradeQuiz } from "@/lib/quiz";
import { track } from "@/lib/utils/track";

vi.mock("@/lib/utils/track", () => ({ track: vi.fn() }));

const catalog = {
  modules: { m: ["c1", "c2"] },
  workflows: { w: 3 },
  scenarios: { s: 2 },
};
const progress = useProgressStore.getState;
const game = useGameStore.getState;
const bookmarks = useBookmarksStore.getState;
const reset = () => {
  localStorage.clear();
  progress().resetAll();
  game().reset();
  bookmarks().clearAll();
};
beforeEach(reset);
afterEach(() => vi.restoreAllMocks());

it("migrates v0 once and resumes on the next step or phase", () => {
  const startedAt = new Date().toISOString();
  localStorage.setItem("asm-progress", JSON.stringify({
    version: 0,
    state: {
      workflowProgress: { w: { currentStep: 0, completedSteps: [0], startedAt } },
      scenarioProgress: { s: { currentPhase: 0, completedPhases: [0], startedAt } },
    },
  }));
  useProgressStore.persist.rehydrate();
  expect(JSON.parse(localStorage.getItem("asm-progress")!).version).toBe(1);
  useProgressStore.persist.rehydrate();
  expect(progress().workflowProgress.w.currentStep).toBe(1);
  expect(progress().scenarioProgress.s.currentPhase).toBe(1);
  progress().completeWorkflowStep("w", 1, 3);
  progress().completeScenarioPhase("s", 1, 2);
  expect(progress().workflowProgress.w.currentStep).toBe(2);
  expect(progress().scenarioProgress.s.currentPhase).toBe(1);
});

it("drops stale indices and revokes completion when the list grows", () => {
  progress().startWorkflow("w");
  progress().completeWorkflowStep("w", 2, 3);
  progress().completeWorkflowStep("w", 0, 2);
  expect(progress().workflowProgress.w.completedSteps).toEqual([0]);
  expect(progress().isWorkflowComplete("w", 2)).toBe(false);
  progress().completeWorkflowStep("w", 1, 2);
  expect(progress().getTotalWorkflowsCompleted()).toBe(1);
  progress().completeWorkflowStep("w", 1, 3);
  expect(progress().getTotalWorkflowsCompleted()).toBe(0);
  progress().startScenario("s");
  progress().completeScenarioPhase("s", 0, 2);
  progress().completeScenarioPhase("s", -1, 2);
  expect(progress().getTotalScenariosCompleted()).toBe(0);
});

it("agrees on custom thresholds and rounding for display, saved passes and events", () => {
  progress().recordQuizAttempt("m", 7, 10, 80);
  expect(progress().isQuizPassed("m")).toBe(false);
  expect(track).toHaveBeenLastCalledWith("Quiz Submitted", { module: "m", passed: false });
  expect(gradeQuiz(2, 3, 67)).toEqual({ percentage: 67, passed: true });
  progress().recordQuizAttempt("m", 2, 3, 67);
  expect(progress().isQuizPassed("m")).toBe(true);
  expect(track).toHaveBeenLastCalledWith("Quiz Submitted", { module: "m", passed: true });
});

it("rebases a click on a newer snapshot even before its storage event arrives", () => {
  localStorage.setItem("asm-progress", JSON.stringify({
    version: 1, state: { moduleStarted: { other: true } },
  }));
  progress().startModule("m");
  expect(progress().moduleStarted).toEqual({ m: true, other: true });
  const stop = syncTabs();
  try {
    localStorage.setItem("asm-shadow-hunt", JSON.stringify({
      version: 0, state: { achievements: { badge: new Date().toISOString() } },
    }));
    window.dispatchEvent(new StorageEvent("storage", { key: "asm-shadow-hunt" }));
    expect(game().award("badge")).toBe(false);
    localStorage.clear();
    window.dispatchEvent(new StorageEvent("storage", { key: null }));
    expect(progress().moduleStarted).toEqual({});
    expect(game().achievements).toEqual({});
  } finally {
    stop();
  }
});

it("merges backups without overwriting stronger results or replaying analytics", () => {
  progress().startModule("m");
  progress().toggleCriterion("m", "c1");
  progress().recordQuizAttempt("m", 7, 10);
  progress().markLabComplete("lab");
  progress().startWorkflow("w");
  progress().completeWorkflowStep("w", 0, 3);
  game().completeLevel("a", { stars: 3, xp: 15, commands: 2, mastery: 100 });
  game().award("badge");
  bookmarks().addBookmark({ id: "doc", title: "Doc", type: "tool" });
  const saved = JSON.stringify(exportProgress());
  reset();
  progress().toggleCriterion("m", "c2");
  progress().recordQuizAttempt("m", 4, 5);
  game().completeLevel("a", { stars: 2, xp: 20, commands: 4 });
  game().toggleMuted();
  vi.clearAllMocks();
  importProgress(saved, catalog);
  const once = exportProgress();
  importProgress(saved, catalog);
  expect(exportProgress()).toEqual(once);
  expect(progress().quizResults.m).toMatchObject({ attempts: 1, bestScore: 4, totalQuestions: 5 });
  expect(progress().completedCriteria.m).toEqual(["c1", "c2"]);
  expect(progress().isLabComplete("lab")).toBe(true);
  expect(game().muted).toBe(true);
  expect(game().levels.a).toMatchObject({ stars: 3, xp: 20, commands: 2 });
  expect(bookmarks().bookmarks).toHaveLength(1);
  expect(track).not.toHaveBeenCalled();
});

it("rejects invalid and future backups before modifying any store", () => {
  const original = exportProgress();
  for (const data of [
    { ...original, version: 2 },
    { ...original, game: { ...original.game, levels: {
      a: { stars: 3, xp: 15, commands: 2, completedAt: new Date().toISOString(), mastery: 101 },
    } } },
    { ...original, bookmarks: [{ type: "constructor" }] },
    { ...original, game: { ...original.game, achievements: { constructor: new Date().toISOString() } } },
  ]) {
    expect(() => importProgress(JSON.stringify(data), catalog)).toThrow();
    expect(exportProgress()).toEqual(original);
  }
});

it("rolls back earlier writes if the second store runs out of space", () => {
  progress().startModule("m");
  const saved = JSON.stringify(exportProgress());
  reset();
  const before = exportProgress();
  const set = Storage.prototype.setItem;
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (this: Storage, key, raw) {
    if (key === "asm-shadow-hunt") throw new Error("quota");
    set.call(this, key, raw);
  });
  expect(() => importProgress(saved, catalog)).toThrow("quota");
  expect(exportProgress()).toEqual(before);
});
