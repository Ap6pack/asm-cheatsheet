import type { GameWorld } from "../types";

/**
 * - `out`: a command's standard output
 * - `err`: standard error, as the real tool would print it
 * - `info`: a note from the simulation itself, not from any real tool
 * - `guard`: the scope guard refusing an out-of-scope active scan
 */
export type LineKind = "out" | "err" | "info" | "guard";

export interface OutputLine {
  text: string;
  kind: LineKind;
}

export interface CommandResult {
  stdout: string[];
  stderr: OutputLine[];
  exitCode: number;
  /** Clear the screen (the `clear` builtin). */
  clear?: boolean;
}

/**
 * What a command did to the game world, beyond its text output. The level
 * engine turns these into map changes, objectives and rewards.
 */
export type GameEvent =
  | { type: "read"; file: string }
  | { type: "discover"; hosts: string[]; via: "passive" | "ct" | "ptr" | "crawl" | "leak" | "tls" | "archive" }
  | { type: "probe"; host: string }
  | { type: "resolve"; host: string }
  | { type: "scan"; host: string }
  | { type: "vuln"; host: string; id: string; severity: string }
  | { type: "fetch"; host: string; path: string }
  | { type: "wildcard"; name: string }
  | { type: "secret"; host: string; detector: string; verified: boolean }
  | { type: "tls"; host: string; issues: string[] }
  | { type: "scope-block"; host: string }
  | { type: "pipeline"; tools: string[] }
  | { type: "easter-egg"; id: string };

export interface ShellState {
  /** The analyst's home directory: file name → contents. */
  files: Record<string, string>;
  /** Files the case ships with. Read-only, so evidence can't be lost. */
  seedFiles: string[];
  env: Record<string, string>;
  history: string[];
  /** Command lines run so far. Each advances the in-world clock a minute. */
  commandCount: number;
  /** Hosts the scope guard refused to scan, in order. */
  scopeBlocks: string[];
  /** Tools this level allows, or null for every tool. */
  allowedTools: string[] | null;
}

export interface ShellContext {
  world: GameWorld;
  /** Mutable for the duration of one command line. */
  state: ShellState;
  /** Lines piped or redirected in, or null when reading from the keyboard. */
  stdin: string[] | null;
  /** True when this stage's output goes to the screen, not a pipe or file. */
  stdoutIsTerminal: boolean;
  now: Date;
  /** The whole command line as typed, for tools that echo it. */
  commandLine: string;
  /** Events this command line produced; tools push onto it. */
  events: GameEvent[];
}

export type CommandHandler = (
  args: string[],
  ctx: ShellContext
) => CommandResult;

export function ok(stdout: string[] = [], stderr: OutputLine[] = []): CommandResult {
  return { stdout, stderr, exitCode: 0 };
}

export function fail(
  message: string | string[],
  exitCode = 1,
  kind: LineKind = "err"
): CommandResult {
  const lines = Array.isArray(message) ? message : [message];
  return {
    stdout: [],
    stderr: lines.map((text) => ({ text, kind })),
    exitCode,
  };
}

export const err = (text: string): OutputLine => ({ text, kind: "err" });
export const info = (text: string): OutputLine => ({ text, kind: "info" });
export const guard = (text: string): OutputLine => ({ text, kind: "guard" });
