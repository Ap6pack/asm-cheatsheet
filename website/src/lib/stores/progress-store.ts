import { create } from "zustand";
import { syncedPersist } from "./synced-persist";
import { advance, validSteps } from "./steps";
import { gradeQuiz } from "../quiz";
import { track } from "@/lib/utils/track";

interface WorkflowProgress {
  currentStep: number;
  completedSteps: number[];
  startedAt: string;
  completedAt?: string;
}

interface ScenarioProgress {
  currentPhase: number;
  completedPhases: number[];
  startedAt: string;
  completedAt?: string;
}

export interface QuizResult {
  bestScore: number;
  totalQuestions: number;
  attempts: number;
  passedAt?: string;
  lastAttemptAt: string;
}

interface ProgressState {
  // Learning module progress
  completedCriteria: Record<string, string[]>;
  moduleStarted: Record<string, boolean>;

  // Workflow progress
  workflowProgress: Record<string, WorkflowProgress>;

  // Scenario progress
  scenarioProgress: Record<string, ScenarioProgress>;

  // Quiz results keyed by module id
  quizResults: Record<string, QuizResult>;

  // Labs the learner has played through to the end, keyed by slug
  labProgress: Record<string, { completedAt: string }>;

  // Actions
  toggleCriterion: (moduleId: string, criterionId: string) => void;
  startModule: (moduleId: string) => void;
  isModuleComplete: (moduleId: string, totalCriteria: number) => boolean;
  getModuleProgress: (moduleId: string, totalCriteria: number) => number;

  startWorkflow: (workflowId: string) => void;
  completeWorkflowStep: (
    workflowId: string,
    step: number,
    totalSteps?: number
  ) => void;
  isWorkflowComplete: (workflowId: string, totalSteps: number) => boolean;

  startScenario: (scenarioId: string) => void;
  completeScenarioPhase: (
    scenarioId: string,
    phase: number,
    totalPhases?: number
  ) => void;

  recordQuizAttempt: (
    moduleId: string,
    score: number,
    totalQuestions: number,
    passingScore?: number
  ) => void;
  isQuizPassed: (moduleId: string) => boolean;

  markLabComplete: (slug: string) => void;
  isLabComplete: (slug: string) => boolean;

  // Stats
  getTotalModulesStarted: () => number;
  getTotalWorkflowsCompleted: () => number;
  getTotalScenariosCompleted: () => number;
  getTotalQuizzesPassed: () => number;
  getTotalLabsCompleted: () => number;

  // Reset
  resetAll: () => void;
}

const initialState = {
  completedCriteria: {} as Record<string, string[]>,
  moduleStarted: {} as Record<string, boolean>,
  workflowProgress: {} as Record<string, WorkflowProgress>,
  scenarioProgress: {} as Record<string, ScenarioProgress>,
  quizResults: {} as Record<string, QuizResult>,
  labProgress: {} as Record<string, { completedAt: string }>,
};

export const useProgressStore = create<ProgressState>()(
  syncedPersist<ProgressState>(
    (set, get) => ({
      ...initialState,

      toggleCriterion: (moduleId: string, criterionId: string) => {
        set((state) => {
          const current = state.completedCriteria[moduleId] ?? [];
          const updated = current.includes(criterionId)
            ? current.filter((id) => id !== criterionId)
            : [...current, criterionId];

          return {
            completedCriteria: {
              ...state.completedCriteria,
              [moduleId]: updated,
            },
          };
        });
      },

      startModule: (moduleId: string) => {
        set((state) => ({
          moduleStarted: {
            ...state.moduleStarted,
            [moduleId]: true,
          },
        }));
      },

      isModuleComplete: (moduleId: string, totalCriteria: number) => {
        const { completedCriteria } = get();
        const completed = completedCriteria[moduleId] ?? [];
        return totalCriteria > 0 && completed.length >= totalCriteria;
      },

      getModuleProgress: (moduleId: string, totalCriteria: number) => {
        if (totalCriteria === 0) return 0;
        const { completedCriteria } = get();
        const completed = completedCriteria[moduleId] ?? [];
        return Math.round((completed.length / totalCriteria) * 100);
      },

      startWorkflow: (workflowId: string) => {
        set((state) => {
          if (state.workflowProgress[workflowId]) return state;
          return {
            workflowProgress: {
              ...state.workflowProgress,
              [workflowId]: {
                currentStep: 0,
                completedSteps: [],
                startedAt: new Date().toISOString(),
              },
            },
          };
        });
      },

      completeWorkflowStep: (
        workflowId: string,
        step: number,
        totalSteps?: number
      ) => {
        set((state) => {
          const existing = state.workflowProgress[workflowId];
          if (!existing) return state;

          if (!Number.isInteger(step) || step < 0 || step >= (totalSteps ?? Infinity)) return state;
          const result = advance(existing.completedSteps, step, totalSteps, existing.completedAt);

          return {
            workflowProgress: {
              ...state.workflowProgress,
              [workflowId]: {
                ...existing,
                currentStep: result.next,
                completedSteps: result.done,
                completedAt: result.completedAt,
              },
            },
          };
        });
      },

      isWorkflowComplete: (workflowId: string, totalSteps: number) => {
        const { workflowProgress } = get();
        const progress = workflowProgress[workflowId];
        if (!progress) return false;
        return totalSteps > 0 && validSteps(progress.completedSteps, totalSteps).length === totalSteps;
      },

      startScenario: (scenarioId: string) => {
        set((state) => {
          if (state.scenarioProgress[scenarioId]) return state;
          return {
            scenarioProgress: {
              ...state.scenarioProgress,
              [scenarioId]: {
                currentPhase: 0,
                completedPhases: [],
                startedAt: new Date().toISOString(),
              },
            },
          };
        });
      },

      completeScenarioPhase: (
        scenarioId: string,
        phase: number,
        totalPhases?: number
      ) => {
        set((state) => {
          const existing = state.scenarioProgress[scenarioId];
          if (!existing) return state;

          if (!Number.isInteger(phase) || phase < 0 || phase >= (totalPhases ?? Infinity)) return state;
          const result = advance(existing.completedPhases, phase, totalPhases, existing.completedAt);

          return {
            scenarioProgress: {
              ...state.scenarioProgress,
              [scenarioId]: {
                ...existing,
                currentPhase: result.next,
                completedPhases: result.done,
                completedAt: result.completedAt,
              },
            },
          };
        });
      },

      recordQuizAttempt: (
        moduleId: string,
        score: number,
        totalQuestions: number,
        passingScore?: number
      ) => {
        const { passed } = gradeQuiz(score, totalQuestions, passingScore);
        track("Quiz Submitted", { module: moduleId, passed });
        set((state) => {
          const existing = state.quizResults[moduleId];
          const now = new Date().toISOString();
          const percentage =
            totalQuestions > 0 ? (score / totalQuestions) * 100 : 0;

          // Keep the best attempt as a score/total pair, compared by
          // percentage. A quiz can gain questions between attempts; taking
          // max(score) alongside the newest total would relabel an earlier
          // 5/5 as "5/8".
          const existingPercentage =
            existing && existing.totalQuestions > 0
              ? (existing.bestScore / existing.totalQuestions) * 100
              : -1;
          const best =
            existing && existingPercentage > percentage
              ? {
                  bestScore: existing.bestScore,
                  totalQuestions: existing.totalQuestions,
                }
              : { bestScore: score, totalQuestions };

          return {
            quizResults: {
              ...state.quizResults,
              [moduleId]: {
                ...best,
                attempts: (existing?.attempts ?? 0) + 1,
                passedAt: existing?.passedAt ?? (passed ? now : undefined),
                lastAttemptAt: now,
              },
            },
          };
        });
      },

      isQuizPassed: (moduleId: string) => {
        const { quizResults } = get();
        return quizResults[moduleId]?.passedAt !== undefined;
      },

      markLabComplete: (slug: string) => {
        // Counted once per browser: replays of a solved lab are not new
        // completions.
        set((state) => {
          if (state.labProgress[slug]) return state;
          track("Lab Completed", { lab: slug });
          return {
            labProgress: {
              ...state.labProgress,
              [slug]: { completedAt: new Date().toISOString() },
            },
          };
        });
      },

      isLabComplete: (slug: string) => {
        return get().labProgress[slug] !== undefined;
      },

      getTotalModulesStarted: () => {
        const { moduleStarted } = get();
        return Object.values(moduleStarted).filter(Boolean).length;
      },

      getTotalWorkflowsCompleted: () => {
        const { workflowProgress } = get();
        return Object.values(workflowProgress).filter(
          (wp) => wp.completedAt !== undefined
        ).length;
      },

      getTotalScenariosCompleted: () => {
        const { scenarioProgress } = get();
        return Object.values(scenarioProgress).filter(
          (sp) => sp.completedAt !== undefined
        ).length;
      },

      getTotalQuizzesPassed: () => {
        const { quizResults } = get();
        return Object.values(quizResults).filter(
          (qr) => qr.passedAt !== undefined
        ).length;
      },

      getTotalLabsCompleted: () => {
        return Object.keys(get().labProgress).length;
      },

      resetAll: () => {
        set({ ...initialState });
      },
    }),
    {
      name: "asm-progress",
      version: 1,
      migrate: (saved, version) => {
        if (version !== 0) throw new Error("Unsupported progress version");
        // v0 saved the index just completed. v1 resumes on the next one.
        // The runner clamps to the current content length on display.
        const data = saved as ProgressState;
        for (const wf of Object.values(data.workflowProgress ?? {})) {
          if (!wf.completedAt && wf.completedSteps.includes(wf.currentStep)) wf.currentStep++;
        }
        for (const sc of Object.values(data.scenarioProgress ?? {})) {
          if (!sc.completedAt && sc.completedPhases.includes(sc.currentPhase)) sc.currentPhase++;
        }
        return data;
      },
    }
  )
);
