"use client";

import * as React from "react";
import { cn } from "@/lib/utils/cn";
import type { OutputLine } from "@/lib/game/shell";

export interface TerminalEntry {
  id: number;
  command: string;
  lines: OutputLine[];
}

interface TerminalProps {
  entries: TerminalEntry[];
  onRun: (command: string) => void;
  /** Words Tab can complete: commands, file names and host names. */
  completions: string[];
  history: string[];
  /** Text a click on the map asks to put on the prompt. */
  draft: { text: string; nonce: number } | null;
  disabled?: boolean;
}

const KIND_CLASS: Record<OutputLine["kind"], string> = {
  out: "text-slate-200",
  err: "text-amber-300",
  info: "text-sky-300 italic",
  guard: "text-rose-300 font-semibold",
};

export const PROMPT = "analyst@asm-lab:~$";

/**
 * The game's terminal. History with ↑/↓, Tab completion, Ctrl+L to clear
 * the screen (the `clear` command does the same), Ctrl+C to drop the line.
 */
export function Terminal({ entries, onRun, completions, history, draft, disabled }: TerminalProps) {
  const [value, setValue] = React.useState("");
  const [cursor, setCursor] = React.useState<number | null>(null);
  const [lastDraft, setLastDraft] = React.useState<number | null>(null);
  const inputRef = React.useRef<HTMLInputElement>(null);
  const scrollRef = React.useRef<HTMLDivElement>(null);

  // A map click fills the prompt; the learner still presses Enter.
  if (draft && draft.nonce !== lastDraft) {
    setLastDraft(draft.nonce);
    setValue(draft.text);
    setCursor(null);
  }

  React.useEffect(() => {
    if (draft) inputRef.current?.focus();
  }, [draft]);

  React.useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [entries]);

  const complete = () => {
    const match = /(\S*)$/.exec(value);
    const word = match?.[1] ?? "";
    if (!word) return;
    const options = [...new Set(completions)].filter((c) => c.startsWith(word) && c !== word);
    if (options.length === 0) return;
    let common = options[0];
    for (const o of options) while (!o.startsWith(common)) common = common.slice(0, -1);
    const next = options.length === 1 ? `${options[0]} ` : common;
    if (next.length > word.length) setValue(value.slice(0, value.length - word.length) + next);
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      onRun(value);
      setValue("");
      setCursor(null);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (history.length === 0) return;
      const next = cursor === null ? history.length - 1 : Math.max(0, cursor - 1);
      setCursor(next);
      setValue(history[next]);
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      if (cursor === null) return;
      const next = cursor + 1;
      if (next >= history.length) {
        setCursor(null);
        setValue("");
      } else {
        setCursor(next);
        setValue(history[next]);
      }
    } else if (e.key === "Tab") {
      e.preventDefault();
      complete();
    } else if (e.key === "l" && e.ctrlKey) {
      e.preventDefault();
      onRun("clear");
    } else if (e.key === "c" && e.ctrlKey && !window.getSelection()?.toString()) {
      e.preventDefault();
      setValue("");
      setCursor(null);
    }
  };

  return (
    <div
      className="flex h-full min-h-0 flex-col rounded-lg border border-slate-700 bg-slate-950 font-mono text-[13px] leading-relaxed shadow-inner"
      onClick={() => {
        if (!window.getSelection()?.toString()) inputRef.current?.focus();
      }}
    >
      <div className="flex items-center gap-1.5 border-b border-slate-800 px-3 py-1.5" aria-hidden>
        <span className="h-2.5 w-2.5 rounded-full bg-rose-500/70" />
        <span className="h-2.5 w-2.5 rounded-full bg-amber-400/70" />
        <span className="h-2.5 w-2.5 rounded-full bg-emerald-500/70" />
        <span className="ml-2 text-xs text-slate-500">analyst@asm-lab: ~</span>
      </div>
      <div
        ref={scrollRef}
        className="min-h-0 flex-1 overflow-y-auto px-3 py-2"
        role="log"
        aria-live="polite"
        aria-label="Terminal output"
      >
        {entries.map((entry) => (
          <div key={entry.id} className="mb-1">
            {entry.command !== "" && (
              <div className="whitespace-pre-wrap break-all text-slate-100">
                <span className="text-emerald-400">{PROMPT}</span> {entry.command}
              </div>
            )}
            {entry.lines.map((line, i) => (
              <div key={i} className={cn("whitespace-pre-wrap break-all", KIND_CLASS[line.kind])}>
                {line.text || " "}
              </div>
            ))}
          </div>
        ))}
        <div className="flex items-center">
          <label htmlFor="game-terminal-input" className="shrink-0 text-emerald-400">
            {PROMPT}
          </label>
          <input
            id="game-terminal-input"
            ref={inputRef}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={onKeyDown}
            disabled={disabled}
            autoComplete="off"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            aria-label="Command"
            className="ml-2 min-w-0 flex-1 bg-transparent text-slate-100 caret-emerald-400 outline-none disabled:opacity-50"
          />
        </div>
      </div>
    </div>
  );
}
