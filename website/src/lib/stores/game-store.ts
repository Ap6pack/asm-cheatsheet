import { create } from "zustand";
import { syncedPersist } from "./synced-persist";
import { masteredWorlds, WORLD_MASTERY_XP, type CampaignEntry } from "@/lib/game/scoring";
import { ACHIEVEMENTS } from "@/lib/game/achievements";

/**
 * Shadow Hunt progress, kept in this browser only.
 *
 * XP can't be farmed by replaying: each level keeps its best run's XP, and
 * the total is the sum of those bests plus badge XP.
 */

export interface LevelRecord {
  stars: number;
  /** Best run's XP. */
  xp: number;
  /** Best single-run mastery. Older saves have no recorded mastery. */
  mastery?: number;
  /** Fewest commands in a completed run. */
  commands: number;
  completedAt: string;
}

interface GameState {
  levels: Record<string, LevelRecord>;
  achievements: Record<string, string>;
  streak: { count: number; lastDay: string | null };
  muted: boolean;

  /** Record a completed run, keeping the best of each measure. */
  completeLevel: (slug: string, run: Omit<LevelRecord, "completedAt">) => void;
  /** Returns true if the badge is new. */
  award: (id: string) => boolean;
  toggleMuted: () => void;
  reset: () => void;
}

const initial = {
  levels: {} as Record<string, LevelRecord>,
  achievements: {} as Record<string, string>,
  streak: { count: 0, lastDay: null as string | null },
  muted: false,
};

export function totalXp(state: Pick<GameState, "levels" | "achievements">, campaign: CampaignEntry[]): number {
  const levelXp = Object.values(state.levels).reduce((s, l) => s + l.xp, 0);
  const badgeXp = Object.keys(state.achievements).reduce(
    (s, id) => s + (ACHIEVEMENTS.find((a) => a.id === id)?.xp ?? 0),
    0
  );
  return levelXp + badgeXp + masteredWorlds(campaign, state.levels).size * WORLD_MASTERY_XP;
}

type Streak = GameState["streak"];

/** UTC calendar days, independent of the simulation clock. */
export function activeStreak(streak: Streak, today = new Date().toISOString().slice(0, 10)) {
  if (!streak.lastDay) return 0;
  const days = (Date.parse(today) - Date.parse(streak.lastDay)) / 86_400_000;
  return days === 0 || days === 1 ? streak.count : 0;
}

/** Independent bests, never a synthetic mastery assembled from different runs. */
export function bestRecord(previous: LevelRecord | undefined, run: LevelRecord): LevelRecord {
  if (!previous) return run;
  const mastery = previous.mastery === undefined && run.mastery === undefined
    ? undefined : Math.max(previous.mastery ?? 0, run.mastery ?? 0);
  return {
    stars: Math.max(previous.stars, run.stars),
    xp: Math.max(previous.xp, run.xp),
    commands: Math.min(previous.commands, run.commands),
    completedAt: previous.completedAt < run.completedAt ? previous.completedAt : run.completedAt,
    mastery,
  };
}

export const useGameStore = create<GameState>()(
  syncedPersist<GameState>(
    (set) => ({
      ...initial,

      completeLevel: (slug, run) => {
        const completedAt = new Date().toISOString();
        const today = completedAt.slice(0, 10);
        set(({ levels, streak }) => ({
          levels: {
            ...levels,
            [slug]: bestRecord(levels[slug], { ...run, completedAt }),
          },
          streak: streak.lastDay === today
            ? streak
            : { count: activeStreak(streak, today) + 1, lastDay: today },
        }));
      },

      award: (id) => {
        let awarded = false;
        set((state) => {
          if (state.achievements[id]) return state;
          awarded = true;
          return { achievements: { ...state.achievements, [id]: new Date().toISOString() } };
        });
        return awarded;
      },

      toggleMuted: () => set(({ muted }) => ({ muted: !muted })),

      reset: () => set({ ...initial }),
    }),
    { name: "asm-shadow-hunt" }
  )
);
