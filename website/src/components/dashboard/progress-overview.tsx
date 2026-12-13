"use client";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { validSteps, type ProgressCatalog } from "@/lib/stores/steps";
import { Progress } from "@/components/ui/progress";
import { useProgressStore, useHydration } from "@/lib/stores";
import { GraduationCap, GitBranch, Shield } from "lucide-react";

export function ProgressOverview({ catalog }: { catalog: ProgressCatalog }) {
  const hydrated = useHydration();
  const { moduleStarted, workflowProgress, scenarioProgress, quizResults } = useProgressStore();

  if (!hydrated) {
    return (
      <div className="grid gap-4 sm:grid-cols-3">
        {[1, 2, 3].map((i) => (
          <Card key={i}>
            <CardContent className="pt-6">
              <div className="h-16 animate-pulse rounded bg-[var(--muted)]" />
            </CardContent>
          </Card>
        ))}
      </div>
    );
  }

  // Recompute from current content. Stored timestamps can outlive a revision.
  const modules = Object.keys(catalog.modules);
  const workflows = Object.entries(catalog.workflows);
  const scenarios = Object.entries(catalog.scenarios);
  const modulesStarted = modules.filter((id) => moduleStarted[id]).length;
  const modulesCompleted = modules.filter((id) => quizResults[id]?.passedAt).length;
  const workflowsStarted = workflows.filter(([id]) => workflowProgress[id]).length;
  const workflowsCompleted = workflows.filter(([id, n]) =>
    n > 0 && validSteps(workflowProgress[id]?.completedSteps ?? [], n).length === n
  ).length;
  const scenariosStarted = scenarios.filter(([id]) => scenarioProgress[id]).length;
  const scenariosCompleted = scenarios.filter(([id, n]) =>
    n > 0 && validSteps(scenarioProgress[id]?.completedPhases ?? [], n).length === n
  ).length;

  const stats = [
    {
      label: "Learning Modules",
      icon: GraduationCap,
      started: modulesStarted,
      completed: modulesCompleted,
      total: modules.length,
      color: "text-green-500",
    },
    {
      label: "Workflows",
      icon: GitBranch,
      started: workflowsStarted,
      completed: workflowsCompleted,
      total: workflows.length,
      color: "text-yellow-500",
    },
    {
      label: "Scenarios",
      icon: Shield,
      started: scenariosStarted,
      completed: scenariosCompleted,
      total: scenarios.length,
      color: "text-red-500",
    },
  ];

  return (
    <div className="grid gap-4 sm:grid-cols-3">
      {stats.map((stat) => {
        const Icon = stat.icon;
        const progress = stat.total > 0 ? Math.round((stat.started / stat.total) * 100) : 0;
        return (
          <Card key={stat.label}>
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-2 text-sm font-medium">
                <Icon className={`h-4 w-4 ${stat.color}`} />
                {stat.label}
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">
                {stat.started}
                <span className="text-sm font-normal text-[var(--muted-foreground)]">
                  /{stat.total}
                </span>
              </div>
              <Progress aria-label={`${stat.label} started`} value={progress} className="mt-2 h-1.5" />
              <p className="mt-1 text-xs text-[var(--muted-foreground)]">
                {stat.started === 0
                  ? "Not started"
                  : `${stat.started} started, ${stat.completed} completed`}
              </p>
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}
