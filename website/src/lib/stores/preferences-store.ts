import { create } from "zustand";
import { persist } from "zustand/middleware";

type DifficultyFilter = "all" | "beginner" | "intermediate" | "advanced";

/** How Shadow Hunt is played: with suggested moves, or by typing alone. */
export type GameStyle = "guided" | "typing";

/** Which terminal Shadow Hunt uses where both are available. */
export type GameTerminal = "builtin" | "linux";

interface PreferencesState {
  // Authorization acknowledgment
  hasAcknowledgedDisclaimer: boolean;
  disclaimerAcknowledgedAt?: string;

  // UI preferences
  sidebarCollapsed: boolean;
  defaultDifficultyFilter: DifficultyFilter;
  /** Unset until the player chooses; the game then picks a default. */
  gameStyle?: GameStyle;
  gameTerminal: GameTerminal;

  // Actions
  acknowledgeDisclaimer: () => void;
  toggleSidebar: () => void;
  setSidebarCollapsed: (collapsed: boolean) => void;
  setDefaultDifficultyFilter: (filter: DifficultyFilter) => void;
  setGameStyle: (style: GameStyle) => void;
  setGameTerminal: (terminal: GameTerminal) => void;
  resetPreferences: () => void;
}

const defaultPreferences = {
  hasAcknowledgedDisclaimer: false,
  disclaimerAcknowledgedAt: undefined as string | undefined,
  sidebarCollapsed: false,
  defaultDifficultyFilter: "all" as DifficultyFilter,
  gameStyle: undefined as GameStyle | undefined,
  gameTerminal: "builtin" as GameTerminal,
};

export const usePreferencesStore = create<PreferencesState>()(
  persist(
    (set) => ({
      ...defaultPreferences,

      acknowledgeDisclaimer: () => {
        set({
          hasAcknowledgedDisclaimer: true,
          disclaimerAcknowledgedAt: new Date().toISOString(),
        });
      },

      toggleSidebar: () => {
        set((state) => ({
          sidebarCollapsed: !state.sidebarCollapsed,
        }));
      },

      setSidebarCollapsed: (collapsed: boolean) => {
        set({ sidebarCollapsed: collapsed });
      },

      setDefaultDifficultyFilter: (filter: DifficultyFilter) => {
        set({ defaultDifficultyFilter: filter });
      },

      setGameStyle: (style: GameStyle) => {
        set({ gameStyle: style });
      },

      setGameTerminal: (terminal: GameTerminal) => {
        set({ gameTerminal: terminal });
      },

      resetPreferences: () => {
        set({ ...defaultPreferences });
      },
    }),
    {
      name: "asm-preferences",
    }
  )
);
