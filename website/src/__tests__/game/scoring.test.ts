import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { extractGameLevels, extractGameWorlds } from "@/lib/content/game";
import { ACHIEVEMENTS } from "@/lib/game/achievements";
import { levelStatus, newRun } from "@/lib/game/level";
import { difficulty, masteredWorlds, scoreRun } from "@/lib/game/scoring";
import { activeStreak, totalXp, useGameStore } from "@/lib/stores/game-store";

const worlds = extractGameWorlds();
const levels = extractGameLevels(worlds);
const level = levels.find((l) => !l.race && l.calls?.length === 2)!;

function finish(wrong = 0) {
  const run = newRun(level);
  run.completed = level.objectives.map((o) => o.id);
  run.commandCount = level.par;
  for (const [i, call] of level.calls!.entries()) {
    run.calls[call.host] = {
      verdict: i >= wrong ? call.verdict : call.verdict === "fine" ? "finding" : "fine",
      at: 1, day: 0,
    };
  }
  return run;
}

describe("Scoring", () => {
  it("caps a wrong decision at one star even at par and scores accuracy proportionally", () => {
    const run = finish(1);
    const status = levelStatus(level, run);
    expect(status).toMatchObject({ complete: true, stars: 1, availableStars: 1 });
    expect(status.starChecks.map((check) => check.met)).toEqual([true, false, false]);
    const score = scoreRun(level, run, status);
    expect(score.components.map((row) => row.earned)).toEqual([18, 30, 20, 15]);
    expect(score).toMatchObject({ mastery: 83, starXp: 25 });
  });

  it("scores staying in scope and command efficiency independently", () => {
    const run = finish();
    run.scopeBlocks = ["blocked"];
    expect(scoreRun(level, run, levelStatus(level, run)).mastery).toBe(80);
    run.scopeBlocks = [];
    run.commandCount = level.par * 2;
    const status = levelStatus(level, run);
    expect(status.stars).toBe(2);
    expect(scoreRun(level, run, status).mastery).toBe(92);
  });

  it("normalizes levels without decisions against 65 available points", () => {
    const simple = { ...level, calls: [] };
    const run = finish();
    run.calls = {};
    expect(scoreRun(simple, run, levelStatus(simple, run))).toMatchObject({
      possible: 65, earned: 65, mastery: 100,
    });
    run.scopeBlocks = ["blocked"];
    expect(scoreRun(simple, run, levelStatus(simple, run)).mastery).toBe(69);
  });

  it("awards neither level XP nor mastery on incomplete or lost runs", () => {
    const run = newRun(level);
    run.xp = 60;
    const status = levelStatus(level, run);
    for (const lost of [false, true]) {
      const result = scoreRun(level, run, { ...status, lost });
      expect(result.xp).toBe(0);
      expect(result.mastery).toBeUndefined();
    }
  });

  it("applies one non-stacking multiplier to base XP and keeps stars flat", () => {
    expect(difficulty({ race: false, decisions: 2, par: 3 }).percent).toBe(100);
    expect(difficulty({ race: false, decisions: 3, par: 3 }).percent).toBe(115);
    expect(difficulty({ race: true, decisions: 4, par: 5 }).percent).toBe(130);
    const run = finish();
    run.xp = 110;
    run.commandCount = 4;
    const advanced = { ...level, par: 4 };
    const boss = { ...advanced, race: { steps: [] } };
    expect(scoreRun(advanced, run, levelStatus(advanced, run))).toMatchObject({
      xp: 202, difficultyXp: 17, starXp: 75,
    });
    expect(scoreRun(boss, run, levelStatus(boss, run)).xp).toBe(218);
  });
});

describe("Campaign rewards", () => {
  const game = useGameStore.getState;
  const campaign = [
    { world: "one", slug: "a" }, { world: "one", slug: "b" }, { world: "two", slug: "c" },
  ];
  const win = { stars: 3, commands: 2, xp: 150, mastery: 100 };
  beforeEach(() => { game().reset(); });
  afterEach(() => { vi.useRealTimers(); });

  it("adds exactly one badge per perfect world, including pre-mastery saves", () => {
    game().completeLevel("a", { stars: 3, commands: 2, xp: 120 });
    expect(game().levels.a.mastery).toBeUndefined();
    expect(masteredWorlds(campaign, game().levels).size).toBe(0);
    game().completeLevel("b", win);
    game().completeLevel("b", win);
    expect(totalXp(game(), campaign)).toBe(120 + 150 + 50);
    game().completeLevel("c", win);
    expect(masteredWorlds(campaign, game().levels)).toEqual(new Set(["one", "two"]));
    expect(totalXp(game(), campaign)).toBe(120 + 300 + 100);
  });

  it("keeps independent best scores and does not stack XP on replay", () => {
    game().completeLevel("a", win);
    game().completeLevel("a", { stars: 2, commands: 4, xp: 155, mastery: 89 });
    game().completeLevel("a", { stars: 1, commands: 1, xp: 75, mastery: 50 });
    useGameStore.persist.rehydrate();
    expect(game().levels.a).toMatchObject({ ...win, xp: 155, commands: 1 });
    expect(totalXp(game(), campaign)).toBe(155);
  });

  it("counts one completion per UTC day and awards each milestone only once", () => {
    vi.useFakeTimers();
    const run = finish();
    const world = worlds.find((entry) => entry.id === level.world)!;
    const milestones = ACHIEVEMENTS.filter((a) => ["on-a-roll", "steady-week", "daily-practice"].includes(a.id));
    for (let day = 1; day <= 30; day++) {
      vi.setSystemTime(Date.UTC(2026, 0, day));
      game().completeLevel("a", win);
      game().completeLevel("a", win);
      expect(game().streak.count).toBe(day);
      const ctx = {
        level, world, run, status: levelStatus(level, run),
        stars: {}, worldLevels: [], streak: game().streak.count,
      };
      const awarded = milestones.filter((badge) => badge.check(ctx) && game().award(badge.id));
      expect(awarded.map((b) => b.xp)).toEqual(
        day === 3 ? [25] : day === 7 ? [50] : day === 30 ? [100] : []
      );
    }
    vi.setSystemTime(Date.UTC(2026, 1, 1));
    expect(activeStreak(game().streak)).toBe(0);
    game().completeLevel("a", win);
    expect(game().streak.count).toBe(1);
    expect(totalXp(game(), campaign)).toBe(150 + 25 + 50 + 100);
  });
});
