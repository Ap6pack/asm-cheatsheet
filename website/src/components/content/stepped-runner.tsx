"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Separator } from "@/components/ui/separator";
import {
  ChevronLeft,
  ChevronRight,
  CheckCircle,
  Circle,
  Clock,
  Play,
} from "lucide-react";
import { useProgressStore, useHydration } from "@/lib/stores";
import { validSteps } from "@/lib/stores/steps";
import { cn } from "@/lib/utils/cn";
import type { RenderedStepBlock } from "@/lib/content/markdown";

interface Step {
  number: number;
  title: string;
  timeEstimate: string;
  /** Prose (rendered server-side) and code, in source order */
  blocks: RenderedStepBlock[];
}

interface SteppedRunnerProps {
  id: string;
  title: string;
  steps: Step[];
  mode: "workflow" | "scenario";
}

export function SteppedRunner({ id, title, steps, mode }: SteppedRunnerProps) {
  const panelId = React.useId();
  const hydrated = useHydration();
  const store = useProgressStore();
  const { startWorkflow } = store;
  const [currentStep, setCurrentStep] = React.useState(0);
  const [started, setStarted] = React.useState(mode === "workflow");

  const isScenario = mode === "scenario";
  const stepLabel = isScenario ? "Phase" : "Step";

  // Restore saved progress once persisted state is readable, and again if
  // this instance is reused for a different workflow/scenario. This is
  // React's "adjust state when an input changes" pattern: it runs during
  // render, so there is no extra effect-driven render pass. Unlike the old
  // effect, it also resets to the start when the new id has no progress.
  const restoreKey = hydrated ? `${mode}:${id}` : null;
  const [restoredFor, setRestoredFor] = React.useState<string | null>(null);
  if (restoreKey !== null && restoreKey !== restoredFor) {
    setRestoredFor(restoreKey);
    // Saved positions can outlive the content they point into (a step
    // removed, or a mis-parsed phase list corrected), so clamp them.
    const lastStep = Math.max(steps.length - 1, 0);
    if (isScenario) {
      const progress = store.scenarioProgress[id];
      setStarted(Boolean(progress));
      setCurrentStep(Math.max(0, Math.min(progress?.currentPhase ?? 0, lastStep)));
    } else {
      setStarted(true);
      setCurrentStep(
        Math.max(0, Math.min(store.workflowProgress[id]?.currentStep ?? 0, lastStep))
      );
    }
  }

  // Viewing a workflow starts it, so completeWorkflowStep has an entry to
  // update. This writes to the external store (idempotent if already
  // started); it sets no component state.
  React.useEffect(() => {
    if (hydrated && !isScenario) startWorkflow(id);
  }, [hydrated, isScenario, id, startWorkflow]);

  const completedSteps = React.useMemo(() => {
    if (!hydrated) return [] as number[];
    const saved = isScenario
      ? store.scenarioProgress[id]?.completedPhases
      : store.workflowProgress[id]?.completedSteps;
    // Ignore indices past the end, as above, so progress can't pass 100%
    return validSteps(saved ?? [], steps.length);
  }, [
    hydrated,
    isScenario,
    id,
    steps.length,
    store.scenarioProgress,
    store.workflowProgress,
  ]);

  const totalProgress =
    steps.length > 0
      ? Math.round((completedSteps.length / steps.length) * 100)
      : 0;

  const handleStart = () => {
    store.startScenario(id);
    setStarted(true);
  };

  const goNext = () => {
    if (isScenario) {
      store.completeScenarioPhase(id, currentStep, steps.length);
    } else {
      store.completeWorkflowStep(id, currentStep, steps.length);
    }
    if (currentStep < steps.length - 1) {
      setCurrentStep(currentStep + 1);
    }
  };

  const goPrev = () => {
    if (currentStep > 0) {
      setCurrentStep(currentStep - 1);
    }
  };

  // Scenario start screen
  if (!started) {
    return (
      <div className="rounded-lg border border-[var(--border)] bg-[var(--background-card)] p-8 text-center">
        <h2 className="text-xl font-semibold mb-2">{title}</h2>
        <p className="text-[var(--muted-foreground)] mb-4">
          {steps.length} phases to complete
        </p>
        <Button onClick={handleStart} size="lg">
          <Play className="mr-2 h-4 w-4" />
          Start Scenario
        </Button>
      </div>
    );
  }

  const step = steps[currentStep];
  if (!step) return null;

  return (
    <div
      className="space-y-6"
      role="region"
      aria-label={`${isScenario ? "Scenario" : "Workflow"}: ${title}`}
    >
      {/* Progress header */}
      <div className="space-y-2">
        <div className="flex items-center justify-between text-sm">
          <span className="text-[var(--muted-foreground)]">
            {stepLabel} {currentStep + 1} of {steps.length}
          </span>
          <span className="font-medium">{totalProgress}% complete</span>
        </div>
        <Progress aria-label={`${title} completion`} value={totalProgress} />
      </div>

      {/* Screen reader announcement */}
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {stepLabel} {currentStep + 1} of {steps.length}: {step.title}.{" "}
        {totalProgress}% complete.
      </div>

      {/* Step indicators */}
      <div className="flex gap-2 flex-wrap" role="tablist" aria-label={`${stepLabel}s`}>
        {steps.map((s, i) => {
          const isCompleted = completedSteps.includes(i);
          const isCurrent = i === currentStep;
          return (
            <button
              key={i}
              onClick={() => setCurrentStep(i)}
              id={`${panelId}-tab-${i}`}
              role="tab"
              aria-controls={panelId}
              tabIndex={isCurrent ? 0 : -1}
              onKeyDown={(event) => {
                const next = {
                  ArrowLeft: (i + steps.length - 1) % steps.length,
                  ArrowRight: (i + 1) % steps.length,
                  Home: 0, End: steps.length - 1,
                }[event.key];
                if (next === undefined) return;
                event.preventDefault();
                setCurrentStep(next);
                document.getElementById(`${panelId}-tab-${next}`)?.focus();
              }}
              aria-selected={isCurrent}
              className={cn(
                "flex min-h-9 min-w-9 items-center justify-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition-colors",
                isCurrent
                  ? "bg-[var(--primary)] text-[var(--primary-foreground)]"
                  : isCompleted
                    ? "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400"
                    : "bg-[var(--muted)] text-[var(--muted-foreground)]"
              )}
            >
              {isCompleted ? (
                <CheckCircle className="h-3 w-3" />
              ) : (
                <Circle className="h-3 w-3" />
              )}
              {isScenario ? `Phase ${s.number}` : s.number}
            </button>
          );
        })}
      </div>

      <Separator />

      {/* Current step content */}
      <div id={panelId} role="tabpanel" tabIndex={0} aria-labelledby={`${panelId}-tab-${currentStep}`}>
        <div className="flex flex-wrap items-center gap-3 mb-4">
          <Badge variant="outline">
            {stepLabel} {step.number}
          </Badge>
          <h2 className="text-xl font-semibold">{step.title}</h2>
          {step.timeEstimate && (
            <span className="flex items-center gap-1 text-sm text-[var(--muted-foreground)]">
              <Clock className="h-3.5 w-3.5" />
              {step.timeEstimate}
            </span>
          )}
        </div>

        {step.blocks.map((block, i) =>
          block.type === "prose" ? (
            <div
              key={i}
              className="step-prose mb-4"
              // Rendered by the site's markdown pipeline (lib/content/markdown),
              // which drops raw HTML from the source
              dangerouslySetInnerHTML={{ __html: block.html }}
            />
          ) : (
            <ClientCodeBlock key={i} code={block.code} html={block.html} />
          )
        )}
      </div>

      {/* Navigation */}
      <nav aria-label={`${stepLabel} navigation`} className="flex flex-wrap items-center justify-between gap-3 pt-4">
        <Button
          variant="outline"
          onClick={goPrev}
          disabled={currentStep === 0}
        >
          <ChevronLeft className="mr-1 h-4 w-4" />
          Previous
        </Button>

        {currentStep === steps.length - 1 ? (
          <Button onClick={goNext}>
            <CheckCircle className="mr-1 h-4 w-4" />
            Complete {isScenario ? "Scenario" : "Workflow"}
          </Button>
        ) : (
          <Button onClick={goNext}>
            Next {stepLabel}
            <ChevronRight className="ml-1 h-4 w-4" />
          </Button>
        )}
      </nav>
    </div>
  );
}

function ClientCodeBlock({ code, html }: { code: string; html: string }) {
  const [copied, setCopied] = React.useState(false);

  const copy = async () => {
    await navigator.clipboard.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="relative group mb-4">
      {/* Highlighted server-side by lib/content/highlight (Shiki), the same
          as CodeBlock; its <pre> takes this container's background */}
      <div
        className="overflow-x-auto rounded-lg border border-[var(--border)] bg-[var(--muted)] p-4 text-sm [&_pre]:!bg-transparent [&_pre]:!p-0"
        dangerouslySetInnerHTML={{ __html: html }}
      />
      <button
        onClick={copy}
        className="absolute right-2 top-2 rounded-md border border-[var(--border)] bg-[var(--background)] px-2 py-1 text-xs pointer-fine:opacity-0 transition-opacity group-hover:opacity-100 focus:opacity-100"
        aria-label={copied ? "Copied to clipboard" : "Copy code"}
      >
        {copied ? "Copied!" : "Copy"}
      </button>
    </div>
  );
}
