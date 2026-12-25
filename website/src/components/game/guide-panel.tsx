"use client";

import * as React from "react";
import { ArrowRight, Check, Compass, Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils/cn";
import { toolCard } from "@/lib/game/tools/catalog";
import type { GuideMove } from "@/lib/game/guide";
import type { TerminalEntry } from "./terminal";

interface GuidePanelProps {
  move: GuideMove | null;
  /** The last command and its output, so the player needn't scroll to the terminal. */
  lastEntry: TerminalEntry | null;
  onRun: (command: string) => void;
  /** Why no command can run right now. */
  waiting?: string;
  /** The evidence and verdict buttons for the host being judged, or just judged. */
  decision: React.ReactNode | null;
  /** Set once the host in `decision` has been judged. */
  onContinue?: () => void;
}

/** The next move, for players who don't know the commands. */
export function GuidePanel({ move, lastEntry, onRun, waiting, decision, onContinue }: GuidePanelProps) {
  return (
    <section aria-labelledby="guide-heading" className="rounded-lg border-2 border-[var(--primary)]/50 bg-[var(--background-card)] p-4">
      <h2 id="guide-heading" className="mb-1 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-[var(--primary)]">
        <Compass className="h-4 w-4" aria-hidden /> {decision ? (onContinue ? "Your decision" : "You decide") : "Your next move"}
      </h2>
      {decision ? (
        <div className="space-y-3">
          {!onContinue && (
            <p className="text-sm">
              Is this a problem? Report a <strong>finding</strong> if an attacker could use it or it shouldn&apos;t be
              public. Choose <strong>fine</strong> if it&apos;s meant to be there.
              {move?.kind === "call" && move.hint && (
                <span className="mt-1 block text-[var(--muted-foreground)]">Tip: {move.hint}</span>
              )}
            </p>
          )}
          {decision}
          {onContinue && (
            <Button onClick={onContinue}>
              Continue <ArrowRight className="ml-2 h-4 w-4" aria-hidden />
            </Button>
          )}
        </div>
      ) : move?.kind === "command" ? (
        <CommandStep key={`${lastEntry?.id ?? 0} ${move.command}`} move={move} onRun={onRun} waiting={waiting} />
      ) : (
        <p className="text-sm">
          The guide has no next step from here. Open a hint under Objectives, or restart the level.
        </p>
      )}
      {!decision && lastEntry && lastEntry.command !== "" && lastEntry.lines.length > 0 && (
        <details className="mt-3 text-sm" open>
          <summary className="cursor-pointer text-xs text-[var(--muted-foreground)]">What the last command showed</summary>
          <pre
            tabIndex={0}
            aria-label="Output of the last command"
            className="mt-1 max-h-40 overflow-auto rounded bg-slate-950 p-2 font-mono text-xs text-slate-200"
          >
            {lastEntry.lines.map((l) => l.text).join("\n")}
          </pre>
        </details>
      )}
    </section>
  );
}

function CommandStep({ move, onRun, waiting }: { move: Extract<GuideMove, { kind: "command" }>; onRun: (command: string) => void; waiting?: string }) {
  const [wrong, setWrong] = React.useState<string[]>([]);
  const [chosen, setChosen] = React.useState(false);
  const runRef = React.useRef<HTMLButtonElement>(null);
  const solved = chosen || move.options.length === 0;
  const lastWrong = wrong.length ? toolCard(wrong[wrong.length - 1]) : undefined;

  // The option button that had focus is gone once it's answered.
  React.useEffect(() => {
    if (chosen) runRef.current?.focus({ preventScroll: true });
  }, [chosen]);

  return (
    <div className="space-y-3">
      <div>
        <p className="text-xs text-[var(--muted-foreground)]">{move.completesGoal ? "Goal" : "First step towards"}</p>
        <p className="font-semibold">{move.goal}</p>
      </div>
      {!solved ? (
        <>
          <p className="text-sm">Which tool would you use?</p>
          <div className="grid gap-2 sm:grid-cols-3">
            {move.options.map((o) => {
              const ruledOut = wrong.includes(o.tool);
              return (
                <button
                  key={o.tool}
                  type="button"
                  disabled={ruledOut}
                  onClick={() => (o.correct ? setChosen(true) : setWrong((w) => [...w, o.tool]))}
                  className={cn(
                    "rounded-md border border-[var(--border-bright)] p-3 text-left text-sm transition-colors",
                    ruledOut ? "opacity-50" : "hover:border-[var(--primary)] hover:bg-[var(--background-elevated)]"
                  )}
                >
                  <span className="block font-medium">{o.label}</span>
                  <span className="mt-1 block font-mono text-xs text-[var(--muted-foreground)]">{o.tool}</span>
                </button>
              );
            })}
          </div>
          <p role="status" className="text-sm text-[var(--muted-foreground)]">
            {lastWrong ? (
              <>
                <strong className="text-[var(--foreground)]">Not {lastWrong.name} this time.</strong>{" "}
                {lastWrong.why || "It's handy for tidying up results, but this step needs something else."} Nothing was
                run, so it cost you nothing. Try another.
              </>
            ) : (
              "A wrong guess here costs nothing."
            )}
          </p>
        </>
      ) : (
        <>
          <p className="flex items-start gap-2 text-sm" role="status">
            <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" aria-hidden />
            <span>
              <strong>{move.tool}</strong>: {move.why || `${move.label}.`}
            </span>
          </p>
          <code className="block whitespace-pre-wrap break-words rounded bg-slate-950 px-3 py-2 font-mono text-sm text-emerald-300">
            {move.command}
          </code>
          {move.hint && <p className="text-sm text-[var(--muted-foreground)]">How it works: {move.hint}</p>}
          <div className="flex flex-wrap items-center gap-3">
            <Button ref={runRef} onClick={() => onRun(move.command)} disabled={!!waiting}>
              <Play className="mr-2 h-4 w-4" aria-hidden /> Run it
            </Button>
            {waiting && <span role="status" className="text-sm text-[var(--muted-foreground)]">{waiting}</span>}
          </div>
        </>
      )}
    </div>
  );
}
