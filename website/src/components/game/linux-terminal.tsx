"use client";

import * as React from "react";
import "@xterm/xterm/css/xterm.css";
import { Button } from "@/components/ui/button";
import { LICENSES_URL, startMachine, type Machine } from "@/lib/game/linux/machine";
import { machineSpec } from "@/lib/game/linux/spec";
import { plainOutput } from "@/lib/game/linux/output";
import type { CommandReport } from "@/lib/game/linux/report";
import type { GameLevel, GameWorld } from "@/lib/game/types";

export interface LinuxTerminalHandle {
  /** Put text on the prompt, and press Enter if `run`. */
  type: (text: string, run?: boolean) => void;
}

interface LinuxTerminalProps {
  world: GameWorld;
  level: GameLevel;
  /** Changes when the level restarts, which resets the machine. */
  attempt: number;
  /** Text a click on the map asks to put on the prompt. */
  draft: { text: string; nonce: number } | null;
  onCommand: (report: CommandReport, output: string[]) => void;
  onReady: (ready: boolean) => void;
  onLeave: () => void;
  ref: React.Ref<LinuxTerminalHandle>;
}

type Phase = { name: "loading"; progress: number } | { name: "starting" } | { name: "ready" } | { name: "failed"; message: string };

/** The game's terminal when it is a real Linux machine. */
export function LinuxTerminal({ world, level, attempt, draft, onCommand, onReady, onLeave, ref }: LinuxTerminalProps) {
  const boxRef = React.useRef<HTMLDivElement>(null);
  const machine = React.useRef<Machine | null>(null);
  const term = React.useRef<import("@xterm/xterm").Terminal | null>(null);
  const captured = React.useRef("");
  const [booted, setBooted] = React.useState(false);
  const [phase, setPhase] = React.useState<Phase>({ name: "loading", progress: 0 });
  const [tries, setTries] = React.useState(0);

  const handlers = React.useRef({ onCommand, onReady });
  React.useEffect(() => {
    handlers.current = { onCommand, onReady };
  });

  // Ctrl+U first, so nothing half-typed ends up in front.
  const type = (text: string, run = false) => {
    machine.current?.type(`\x15${text}${run ? "\n" : ""}`);
    if (!run) term.current?.focus();
  };
  React.useImperativeHandle(ref, () => ({ type }));
  const lastDraft = React.useRef(draft?.nonce);
  React.useEffect(() => {
    if (!draft || draft.nonce === lastDraft.current) return;
    lastDraft.current = draft.nonce;
    type(draft.text);
  }, [draft]);

  React.useEffect(() => {
    let closed = false;
    const abort = new AbortController();
    const cleanup: (() => void)[] = [() => abort.abort()];
    const start = async () => {
      const [{ Terminal }, { FitAddon }] = await Promise.all([import("@xterm/xterm"), import("@xterm/addon-fit")]);
      if (closed || !boxRef.current) return;
      const t = new Terminal({
        // xterm measures text on a canvas, which can't read CSS variables.
        fontFamily: getComputedStyle(boxRef.current).fontFamily,
        fontSize: 13,
        lineHeight: 1.25,
        cursorBlink: true,
        scrollback: 3000,
        screenReaderMode: true,
        theme: { background: "#020617", foreground: "#e2e8f0", cursor: "#34d399", green: "#34d399" },
      });
      const fit = new FitAddon();
      t.loadAddon(fit);
      t.open(boxRef.current);
      fit.fit();
      // Tab completes names, as in any shell, so Shift+Tab has to be the way out
      // for people who use only a keyboard.
      t.attachCustomKeyEventHandler((e) => !(e.key === "Tab" && e.shiftKey));
      t.textarea?.setAttribute("aria-label", "Linux terminal. Press Shift+Tab to leave it.");
      term.current = t;
      cleanup.push(() => t.dispose());

      const decoder = new TextDecoder();
      const m = await startMachine({
        onProgress: (progress) => !closed && setPhase({ name: "loading", progress }),
        onOutput: (bytes) => {
          if (closed) return;
          t.write(bytes);
          captured.current = (captured.current + decoder.decode(bytes, { stream: true })).slice(-60_000);
        },
        onCommand: (report) => {
          // The last of the output can arrive just after the report.
          setTimeout(() => {
            if (closed) return;
            const output = plainOutput(captured.current);
            captured.current = "";
            handlers.current.onCommand(report, output);
          }, 30);
        },
      }, abort.signal);
      if (closed) return m.destroy();
      machine.current = m;
      cleanup.push(() => {
        machine.current = null;
        m.destroy();
      });
      t.onData((data) => m.type(data));
      t.onResize(({ cols, rows }) => m.resize(cols, rows));
      const observer = new ResizeObserver(() => fit.fit());
      observer.observe(boxRef.current);
      cleanup.push(() => observer.disconnect());
      setBooted(true);
    };
    start().catch((e: Error) => !closed && setPhase({ name: "failed", message: e.message }));
    return () => {
      closed = true;
      term.current = null;
      setBooted(false);
      for (const f of cleanup.reverse()) f();
    };
  }, [tries]);

  // Load the level once the machine is up, and again on every restart.
  React.useEffect(() => {
    const m = machine.current;
    const t = term.current;
    if (!booted || !m || !t) return;
    let stale = false;
    setPhase({ name: "starting" });
    handlers.current.onReady(false);
    t.reset();
    m.level(machineSpec(world, level), Date.parse(world.clock), { cols: t.cols, rows: t.rows }).then(
      () => {
        if (stale) return;
        captured.current = "";
        setPhase({ name: "ready" });
        handlers.current.onReady(true);
        t.focus();
      },
      (e: Error) => !stale && setPhase({ name: "failed", message: e.message })
    );
    return () => {
      stale = true;
    };
  }, [booted, world, level, attempt]);

  return (
    <div className="relative flex h-full min-h-0 flex-col rounded-lg border border-slate-700 bg-slate-950 shadow-inner">
      <div className="flex items-center gap-1.5 border-b border-slate-800 px-3 py-1.5 font-mono text-xs text-slate-400">
        <span className="h-2 w-2 rounded-full bg-emerald-500" aria-hidden /> Real Linux
        <a href={LICENSES_URL} target="_blank" rel="noreferrer" className="ml-auto hover:text-slate-200 hover:underline">
          Licences
        </a>
        <button type="button" onClick={onLeave} className="ml-3 underline hover:text-slate-200">
          Use the built-in terminal
        </button>
      </div>
      <div ref={boxRef} className="min-h-0 flex-1 overflow-hidden px-2 py-1 font-mono" data-testid="linux-terminal" />
      {phase.name !== "ready" && (
        <div role="status" className="absolute inset-x-0 bottom-0 top-8 flex flex-col items-center justify-center gap-3 rounded-b-lg bg-slate-950 px-6 text-center text-sm text-slate-300">
          {phase.name === "loading" && (
            <>
              <p>Downloading your Linux machine… {Math.round(phase.progress * 100)}%</p>
              <div className="h-1.5 w-56 overflow-hidden rounded-full bg-slate-800" aria-hidden>
                <div className="h-full bg-emerald-400 transition-all" style={{ width: `${phase.progress * 100}%` }} />
              </div>
            </>
          )}
          {phase.name === "starting" && <p>Setting up the level…</p>}
          {phase.name === "failed" && (
            <>
              <p>Your Linux machine couldn&apos;t start. {phase.message}</p>
              <Button
                size="sm"
                onClick={() => {
                  setPhase({ name: "loading", progress: 0 });
                  setTries((n) => n + 1);
                }}
              >
                Try again
              </Button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
