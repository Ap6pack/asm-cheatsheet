import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { ProgressOverview } from "@/components/dashboard/progress-overview";

vi.mock("@/lib/stores", () => ({
  useProgressStore: vi.fn(),
  useHydration: vi.fn(),
}));

import { useHydration, useProgressStore } from "@/lib/stores";

const catalog = {
  modules: Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`mod-${i + 1}`, []])),
  workflows: Object.fromEntries(Array.from({ length: 6 }, (_, i) => [`wf-${i}`, 2])),
  scenarios: Object.fromEntries(Array.from({ length: 4 }, (_, i) => [`sc-${i}`, 3])),
};

beforeEach(() => {
  vi.clearAllMocks();
  (useHydration as ReturnType<typeof vi.fn>).mockReturnValue(true);
  (useProgressStore as unknown as ReturnType<typeof vi.fn>).mockReturnValue({
    moduleStarted: {},
    workflowProgress: {},
    scenarioProgress: {},
    quizResults: {},
  });
});

describe("ProgressOverview", () => {
  it("renders three stat cards", () => {
    render(<ProgressOverview catalog={catalog} />);
    expect(screen.getByText("Learning Modules")).toBeDefined();
    expect(screen.getByText("Workflows")).toBeDefined();
    expect(screen.getByText("Scenarios")).toBeDefined();
  });

  it("shows totals for each category", () => {
    render(<ProgressOverview catalog={catalog} />);
    expect(screen.getByText("/12")).toBeDefined();
    expect(screen.getByText("/6")).toBeDefined();
    expect(screen.getByText("/4")).toBeDefined();
  });

  it("shows skeleton when not hydrated", () => {
    (useHydration as ReturnType<typeof vi.fn>).mockReturnValue(false);
    const { container } = render(
      <ProgressOverview catalog={catalog} />
    );
    expect(container.querySelectorAll(".animate-pulse").length).toBe(3);
  });

  it("shows not started text when no progress", () => {
    render(<ProgressOverview catalog={catalog} />);
    const notStartedElements = screen.getAllByText("Not started");
    expect(notStartedElements.length).toBe(3);
  });

  it("counts only unique steps that still exist in published content", () => {
    (useProgressStore as unknown as ReturnType<typeof vi.fn>).mockReturnValue({
      moduleStarted: {},
      quizResults: {},
      workflowProgress: {
        "wf-0": { completedSteps: [0, 0, 2], completedAt: "2025-01-01" },
        removed: { completedSteps: [0, 1], completedAt: "2025-01-01" },
      },
      scenarioProgress: { "sc-0": { completedPhases: [0, 1, 2, 3] } },
    });
    render(<ProgressOverview catalog={catalog} />);
    expect(screen.getByText("1 started, 0 completed")).toBeVisible();
    expect(screen.getByText("1 started, 1 completed")).toBeVisible();
    expect(screen.getByRole("progressbar", { name: "Workflows started" }))
      .toHaveAttribute("aria-valuenow", "17");
  });

  it("shows started count when modules have progress", () => {
    (useProgressStore as unknown as ReturnType<typeof vi.fn>).mockReturnValue({
      moduleStarted: { "mod-1": true, "mod-2": true },
      workflowProgress: {},
      scenarioProgress: {},
      quizResults: {
        "mod-1": {
          bestScore: 4,
          totalQuestions: 5,
          attempts: 1,
          passedAt: "2026-01-01T00:00:00.000Z",
          lastAttemptAt: "2026-01-01T00:00:00.000Z",
        },
      },
    });
    render(<ProgressOverview catalog={catalog} />);
    expect(screen.getByText("2 started, 1 completed")).toBeDefined();
  });
});
