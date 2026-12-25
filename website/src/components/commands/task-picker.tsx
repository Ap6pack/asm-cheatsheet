"use client";

import * as React from "react";
import { ArrowRight } from "lucide-react";
import { CopyButton } from "@/components/content/copy-button";
import type { CommandTask } from "@/lib/content/command-tasks";

export type TaskData = Omit<CommandTask, "steps"> & {
  steps: (CommandTask["steps"][number] & { /** Server-rendered Shiki HTML */ html: string })[];
};

interface TaskPickerProps {
  tasks: TaskData[];
  activeId: string | null;
  /** Called with null to close the open task */
  onPick: (id: string | null) => void;
  /** Called to open a task from a link further down, which moves the page to it */
  onJump: (id: string) => void;
  onSeeAll: (category: string) => void;
  headingRef: React.Ref<HTMLHeadingElement>;
}

const linkClass = "inline-flex items-center gap-1 text-left text-sm text-[var(--primary)] hover:underline";

export function TaskPicker({ tasks, activeId, onPick, onJump, onSeeAll, headingRef }: TaskPickerProps) {
  const active = tasks.find((t) => t.id === activeId);
  const next = active && tasks.find((t) => t.id === active.next);

  return (
    <section aria-labelledby="tasks-heading">
      <h2 id="tasks-heading" className="mb-3 text-xl font-semibold">
        What do you want to do?
      </h2>
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
        {tasks.map((task) => {
          const open = task.id === activeId;
          return (
            <button
              key={task.id}
              type="button"
              aria-expanded={open}
              aria-controls={open ? "task-panel" : undefined}
              onClick={() => onPick(open ? null : task.id)}
              className={`rounded-lg border bg-[var(--background-card)] px-3.5 py-3 text-left text-sm font-medium transition-colors hover:border-[var(--primary)] ${
                open
                  ? "border-[var(--primary)] text-[var(--primary)] ring-1 ring-[var(--primary)]"
                  : "border-[var(--border-bright)]"
              }`}
            >
              {task.title}
            </button>
          );
        })}
      </div>

      {active && (
        <div
          id="task-panel"
          className="mt-3.5 rounded-xl border border-[var(--primary)] bg-[var(--background-card)] p-4 sm:p-5"
        >
          <h3 ref={headingRef} tabIndex={-1} className="scroll-mt-24 text-lg font-semibold outline-none">
            {active.title}
          </h3>
          <p className="mt-1 text-sm text-[var(--muted-foreground)]">{active.summary}</p>
          <p className="mt-3 border-l-4 border-amber-500 py-0.5 pl-3 text-sm">{active.caution}</p>
          <ol className="mt-4 space-y-2.5">
            {active.steps.map((step, i) => (
              <li
                key={step.code}
                className={`rounded-lg bg-[var(--muted)] px-3.5 py-3 ${i === 0 ? "ring-1 ring-[var(--primary)]" : ""}`}
              >
                <div className="flex items-center justify-between gap-3">
                  <span
                    className={`text-xs font-bold uppercase tracking-wide ${
                      i === 0 ? "text-[var(--primary)]" : "text-[var(--muted-foreground)]"
                    }`}
                  >
                    {step.label}
                  </span>
                  <CopyButton
                    code={step.code}
                    label={`Copy: ${step.code}`}
                    showText
                    className="-my-1 shrink-0 border border-[var(--border-bright)]"
                  />
                </div>
                <p className="mb-1.5 mt-1 text-sm">{step.text}</p>
                <div
                  className="text-sm [&_pre]:overflow-x-auto [&_pre]:!bg-transparent [&_pre]:!p-0"
                  dangerouslySetInnerHTML={{ __html: step.html }}
                />
              </li>
            ))}
          </ol>
          <p className="mt-4 text-sm text-[var(--muted-foreground)]">
            <strong className="text-[var(--foreground)]">What you&apos;ll get:</strong> {active.result}
          </p>
          <div className="mt-3 flex flex-wrap gap-x-6 gap-y-2">
            {next && (
              <button type="button" onClick={() => onJump(next.id)} className={linkClass}>
                Next: {next.title} <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden />
              </button>
            )}
            <button type="button" onClick={() => onSeeAll(active.category)} className={linkClass}>
              All {active.category} commands <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden />
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
