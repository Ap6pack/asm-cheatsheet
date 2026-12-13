import { z } from "zod";
import { useProgressStore, useGameStore, useBookmarksStore } from "./index";
import { validSteps, type ProgressCatalog } from "./steps";

const id = z.string().max(200).regex(/^[a-z0-9_-]+$/i)
  .refine((value) => !(value in Object.prototype));
const date = z.iso.datetime();
const count = z.int().nonnegative();
const dates = { startedAt: date, completedAt: date.optional() };
const quiz = z.object({
  attempts: count.positive(), bestScore: count, totalQuestions: count.positive(),
  lastAttemptAt: date, passedAt: date.optional(),
}).refine((result) => result.bestScore <= result.totalQuestions);

// Parse the entire file before making any change. Only data fields survive
// parsing, never actions, preferences or authorization acknowledgments.
const schema = z.object({
  format: z.literal("asm-cheatsheet"),
  version: z.literal(1),
  progress: z.object({
    moduleStarted: z.record(id, z.boolean()),
    completedCriteria: z.record(id, z.array(id)),
    workflowProgress: z.record(id, z.object({
      ...dates, currentStep: count, completedSteps: z.array(count),
    })),
    scenarioProgress: z.record(id, z.object({
      ...dates, currentPhase: count, completedPhases: z.array(count),
    })),
    labProgress: z.record(id, z.object({ completedAt: date })),
    quizResults: z.record(id, quiz),
  }),
  game: z.object({
    levels: z.record(id, z.object({
      stars: count.max(3), xp: count, commands: count, completedAt: date,
    })),
    achievements: z.record(id, date),
    streak: z.object({ count, lastDay: z.iso.date().nullable() }),
  }),
  bookmarks: z.array(z.object({
    id, title: z.string().max(500), category: z.string().max(200).optional(),
    type: z.enum(["command", "tool", "workflow", "scenario", "lab"]), addedAt: date,
  })),
});

type Backup = z.infer<typeof schema>;
const stores = [useProgressStore, useGameStore, useBookmarksStore];

export function exportProgress(): Backup {
  return schema.parse({
    format: "asm-cheatsheet",
    version: 1,
    progress: useProgressStore.getState(),
    game: useGameStore.getState(),
    bookmarks: useBookmarksStore.getState().bookmarks,
  });
}

function earlier(a?: string, b?: string) {
  return !a || (b && b < a) ? b : a;
}

/** Merge is idempotent. Importing twice must not farm XP or quiz attempts. */
function merge(local: Backup, file: Backup, catalog: ProgressCatalog) {
  const p = local.progress;
  const incoming = file.progress;
  for (const [key, criteria] of Object.entries(catalog.modules)) {
    if (incoming.moduleStarted[key]) p.moduleStarted[key] = true;
    if (incoming.completedCriteria[key]) {
      const done = new Set([...(p.completedCriteria[key] ?? []), ...incoming.completedCriteria[key]]);
      p.completedCriteria[key] = criteria.filter((item) => done.has(item));
    }
    const result = incoming.quizResults[key];
    if (!result) continue;
    const old = p.quizResults[key];
    if (!old) {
      p.quizResults[key] = result;
      continue;
    }
    const best = old.bestScore / old.totalQuestions >= result.bestScore / result.totalQuestions
      ? old : result;
    p.quizResults[key] = {
      ...best,
      attempts: Math.max(old.attempts, result.attempts),
      passedAt: earlier(old.passedAt, result.passedAt),
      lastAttemptAt: old.lastAttemptAt > result.lastAttemptAt ? old.lastAttemptAt : result.lastAttemptAt,
    };
  }
  for (const [key, row] of Object.entries(incoming.workflowProgress)) {
    const total = catalog.workflows[key];
    if (!total) continue;
    const old = p.workflowProgress[key];
    const done = validSteps([...(old?.completedSteps ?? []), ...row.completedSteps], total);
    p.workflowProgress[key] = {
      startedAt: earlier(old?.startedAt, row.startedAt)!,
      currentStep: Math.min(total - 1, Math.max(old?.currentStep ?? 0, row.currentStep)),
      completedSteps: done,
      completedAt: done.length === total
        ? earlier(old?.completedAt, row.completedAt) ?? new Date().toISOString() : undefined,
    };
  }
  for (const [key, row] of Object.entries(incoming.scenarioProgress)) {
    const total = catalog.scenarios[key];
    if (!total) continue;
    const old = p.scenarioProgress[key];
    const done = validSteps([...(old?.completedPhases ?? []), ...row.completedPhases], total);
    p.scenarioProgress[key] = {
      startedAt: earlier(old?.startedAt, row.startedAt)!,
      currentPhase: Math.min(total - 1, Math.max(old?.currentPhase ?? 0, row.currentPhase)),
      completedPhases: done,
      completedAt: done.length === total
        ? earlier(old?.completedAt, row.completedAt) ?? new Date().toISOString() : undefined,
    };
  }
  p.labProgress = { ...incoming.labProgress, ...p.labProgress };
  const game = local.game;
  game.achievements = { ...file.game.achievements, ...game.achievements };
  for (const [key, run] of Object.entries(file.game.levels)) {
    const prev = game.levels[key];
    game.levels[key] = prev ? {
      stars: Math.max(prev.stars, run.stars),
      xp: Math.max(prev.xp, run.xp),
      commands: Math.min(prev.commands, run.commands),
      completedAt: earlier(prev.completedAt, run.completedAt)!,
    } : run;
  }
  const streak = file.game.streak;
  if ((streak.lastDay ?? "") > (game.streak.lastDay ?? "") ||
      (streak.lastDay === game.streak.lastDay && streak.count > game.streak.count)) {
    game.streak = streak;
  }
  const bookmarks = new Map(local.bookmarks.map((item) => [item.id, item]));
  for (const item of file.bookmarks) {
    if (!bookmarks.has(item.id)) bookmarks.set(item.id, item);
  }
  local.bookmarks = [...bookmarks.values()];
  return local;
}

export function importProgress(text: string, catalog: ProgressCatalog) {
  const file = schema.parse(JSON.parse(text));
  const originals = stores.map((store) => {
    store.persist.rehydrate();
    if (!store.persist.hasHydrated()) throw new Error("Could not load local data");
    const key = store.persist.getOptions().name!;
    return { key, raw: localStorage.getItem(key) };
  });
  const result = merge(exportProgress(), file, catalog);
  try {
    useProgressStore.setState(result.progress);
    useGameStore.setState(result.game);
    useBookmarksStore.setState({ bookmarks: result.bookmarks });
  } catch (error) {
    // Roll back earlier writes if a later store runs out of space.
    for (const { key, raw } of originals) {
      if (raw === null) localStorage.removeItem(key);
      else if (localStorage.getItem(key) !== raw) localStorage.setItem(key, raw);
    }
    for (const store of stores) store.persist.rehydrate();
    throw error;
  }
}
