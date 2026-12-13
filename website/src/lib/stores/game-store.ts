import { create } from "zustand";
import { syncedPersist } from "./synced-persist";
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
  completeLevel: (slug: string, run: { stars: number; xp: number; commands: number }) => void;
  /** Returns true if the badge is new. */
  award: (id: string) => boolean;
  /** Count today towards the daily streak. */
  touchStreak: (today?: string) => void;
  toggleMuted: () => void;
  reset: () => void;
}

const initial = {
  levels: {} as Record<string, LevelRecord>,
  achievements: {} as Record<string, string>,
  streak: { count: 0, lastDay: null as string | null },
  muted: false,
};

export function totalXp(state: Pick<GameState, "levels" | "achievements">): number {
  const levelXp = Object.values(state.levels).reduce((s, l) => s + l.xp, 0);
  const badgeXp = Object.keys(state.achievements).reduce(
    (s, id) => s + (ACHIEVEMENTS.find((a) => a.id === id)?.xp ?? 0),
    0
  );
  return levelXp + badgeXp;
}

const dayString = (d: Date) => d.toISOString().slice(0, 10);

export const useGameStore = create<GameState>()(
  syncedPersist<GameState>(
    (set) => ({
      ...initial,

      completeLevel: (slug, run) => {
        set(({ levels }) => {
          const prev = levels[slug];
          return {
            levels: {
              ...levels,
              [slug]: {
                stars: Math.max(prev?.stars ?? 0, run.stars),
                xp: Math.max(prev?.xp ?? 0, run.xp),
                commands: Math.min(prev?.commands ?? Infinity, run.commands),
                completedAt: prev?.completedAt ?? new Date().toISOString(),
              },
            },
          };
        });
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

      touchStreak: (today = dayString(new Date())) => {
        set((state) => {
          const { lastDay, count } = state.streak;
          if (lastDay === today) return state;
          const yesterday = dayString(new Date(Date.parse(today) - 86_400_000));
          return { streak: { count: lastDay === yesterday ? count + 1 : 1, lastDay: today } };
        });
      },

      toggleMuted: () => set(({ muted }) => ({ muted: !muted })),

      reset: () => set({ ...initial }),
    }),
    { name: "asm-shadow-hunt" }
  )
);
