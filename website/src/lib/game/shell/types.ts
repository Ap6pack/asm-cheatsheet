import type { DiscoveryRoute, GameWorld } from "../types";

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
  | { type: "discover"; hosts: string[]; via: DiscoveryRoute }
  | { type: "probe"; host: string }
  | { type: "resolve"; host: string }
  | { type: "scan"; host: string }
  /** shodan showed its stored record for the host. */
  | { type: "index"; host: string }
  /** whois showed the registration record of a domain. */
  | { type: "whois"; domain: string }
  | { type: "vuln"; host: string; id: string; severity: string }
  | { type: "fetch"; host: string; path: string }
  | { type: "wildcard"; name: string }
  /** A DNS query for `rtype` records of `name`. */
  | { type: "record"; name: string; rtype: string }
  | { type: "secret"; host: string; detector: string; verified: boolean }
  /** zizmor audited a repository's workflows and reported these audits. */
  | { type: "audit"; repo: string; audits: string[] }
  /** kubectl queried an API server; `resource` is set when it was read (not forbidden). */
  | { type: "cluster"; host: string; resource?: string }
  /** crane talked to a registry; `ref` is set when it read an image's config. */
  | { type: "image"; host: string; ref?: string }
  /** jwt decoded a token that `host` hands out. */
  | { type: "jwt"; host: string; sub: string }
  /** npm view looked a package up on the public registry. */
  | { type: "package"; name: string; published: boolean }
  | { type: "tls"; host: string; issues: string[] }
  | { type: "scope-block"; host: string }
  /** notify sent these lines as alerts, in one batch. */
  | { type: "notify"; lines: string[] }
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
  /** Day of the world's timeline: `sleep 1d` adds one. */
  day: number;
  /** Installed cron entries, as `crontab -l` prints them. */
  crontab: string[];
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
  /**
   * Run another command line in this same shell (for scripts and cron).
   * Shares state and events with the caller.
   */
  run: (line: string) => { lines: OutputLine[]; exitCode: number };
  /** How deeply scripts are nested, to stop a script calling itself forever. */
  depth: number;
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
