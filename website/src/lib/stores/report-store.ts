import { create } from "zustand";
import { syncedPersist } from "./synced-persist";
import { EMPTY_DRAFT, type ReportDraft } from "@/lib/labs/report";

interface ReportState {
  /** Findings reports in progress, keyed by lab slug. */
  drafts: Record<string, ReportDraft>;
  updateDraft: (slug: string, change: (draft: ReportDraft) => ReportDraft) => void;
  clearDraft: (slug: string) => void;
}

export const useReportStore = create<ReportState>()(
  syncedPersist<ReportState>(
    (set) => ({
      drafts: {},

      updateDraft: (slug, change) => {
        set((state) => {
          const old = state.drafts[slug] ?? EMPTY_DRAFT;
          const next = change(old);
          if (next === old) return state;
          return {
            drafts: {
              ...state.drafts,
              [slug]: { ...next, updatedAt: new Date().toISOString() },
            },
          };
        });
      },

      clearDraft: (slug) => {
        set((state) => {
          const drafts = { ...state.drafts };
          delete drafts[slug];
          return { drafts };
        });
      },
    }),
    { name: "asm-reports", version: 1 }
  )
);
