import { runCommand, type ShellState } from "./shell";
import { parseCommandLine } from "./shell/parse";
import { applyEvents, callAvailable, type LevelRun } from "./level";
import { TOOL_CATALOG, toolCard, type ToolCard } from "./tools/catalog";
import type { GameLevel, GameWorld } from "./types";

/**
 * "Guide me": play without knowing any commands. The guide suggests the next
 * move, the player picks the right tool for it from a few described in plain
 * words, and the game shows and runs the command. Judging hosts stays the
 * player's job.
 *
 * Moves come from each level's tested `solution`, so levels need no extra
 * content. Every candidate is simulated first: a step whose work is already
 * done (because the player typed their own command) is skipped.
 */

export interface GuideOption {
  tool: string;
  /** What the tool does, in plain words. */
  label: string;
  correct: boolean;
}

export type GuideMove =
  /** A host has enough evidence to judge. Always comes before the next command. */
  | { kind: "call"; host: string; hint?: string }
  | {
      kind: "command";
      command: string;
      tool: string;
      label: string;
      why: string;
      /** What this move is for: an objective's text. */
      goal: string;
      /** False when more steps are needed after this one to meet the goal. */
      completesGoal: boolean;
      hint?: string;
      /** Empty when the last move used the same tool, so there's nothing to choose. */
      options: GuideOption[];
    };

/** Friendlier wording than `help` uses for the shell's own commands. */
const PLAIN_WORDS: Record<string, string> = {
  cat: "open a file and read it",
  grep: "pick matching lines out of a file",
  cut: "pull one column out of a file",
  sort: "sort a list and drop duplicates",
  echo: "write your answer into a file",
  bash: "run a saved script",
  sleep: "wait until tomorrow morning",
};

const describe = (card: ToolCard) => {
  const text = PLAIN_WORDS[card.name] ?? card.summary;
  return text[0].toUpperCase() + text.slice(1);
};

/** The known tools a command line uses, in order. */
export function toolsIn(command: string): ToolCard[] {
  const parsed = parseCommandLine(command, {});
  if (!parsed.ok) return [];
  return parsed.stages.map((s) => toolCard(s.argv[0])).filter((c): c is ToolCard => c !== undefined);
}

/** The tool a command is about: its first ASM tool, or failing that its first command. */
function mainTool(command: string): ToolCard | undefined {
  const used = toolsIn(command);
  return used.find((c) => !c.basic) ?? used[0];
}

function buildOptions(level: GameLevel, command: string, tool: ToolCard, step: number): GuideOption[] {
  const used = new Set(toolsIn(command).map((c) => c.name));
  const free = TOOL_CATALOG.filter((c) => !used.has(c.name));
  const levelTools = free.filter((c) => level.tools.includes(c.name));
  // Vary the wrong answers from step to step. Early levels unlock too few
  // tools to fill the list, so everyday shell commands make up the rest.
  const start = levelTools.length ? (step * 2) % levelTools.length : 0;
  const wrong = [
    ...levelTools.slice(start),
    ...levelTools.slice(0, start),
    ...free.filter((c) => c.name === "cat" || c.name === "sort" || c.name === "grep"),
  ].slice(0, 2);
  const options = wrong.map((c) => ({ tool: c.name, label: describe(c), correct: false }));
  // Stable for a given step, so options never move while the player is choosing.
  options.splice((level.number + step) % 3, 0, { tool: tool.name, label: describe(tool), correct: true });
  return options;
}

/** Drop the parts of a decision hint that explain where to click: the guide does that. */
export function decisionTip(hint: string | undefined): string | undefined {
  return hint
    ?.split(/(?<=[.?!])\s+/)
    .filter((sentence) => !/\bclick\b|\bbutton\b|\bcall\b|make it straight away/i.test(sentence))
    .join(" ") || undefined;
}

/** The parts of a playthrough a command can usefully change. */
function progress(run: LevelRun, shell: ShellState): string {
  return JSON.stringify([
    { ...run, commandCount: 0, xp: 0, xpByKind: {}, eggs: [], pipelines: Math.min(run.pipelines, 1) },
    shell.files,
    shell.crontab,
    shell.day,
  ]);
}

export function nextMove(world: GameWorld, level: GameLevel, shell: ShellState, run: LevelRun): GuideMove | null {
  const calls = level.objectives.find((o) => o.goal.type === "calls");
  const ready = (level.calls ?? []).find((c) => !run.calls[c.host] && callAvailable(c, run));
  if (ready) return { kind: "call", host: ready.host, hint: decisionTip(calls?.hint) };

  const before = progress(run, shell);
  const simulate = (command: string) => {
    const result = runCommand(world, shell, command);
    const after = applyEvents(world, level, run, result.events, result.state).run;
    return {
      useful: progress(after, result.state) !== before && after.scopeBlocks.length === run.scopeBlocks.length,
      completed: level.objectives.filter((o) => after.completed.includes(o.id) && !run.completed.includes(o.id)),
    };
  };

  // Steps not run yet. Counted, because a solution can repeat `sleep 1d`.
  const ran = shell.history.map((h) => h.trim());
  const steps = level.solution.map((command, step) => ({ command, step }));
  const remaining = steps.filter(({ command }) => {
    const i = ran.indexOf(command);
    if (i === -1) return true;
    ran.splice(i, 1);
    return false;
  });
  let found: { command: string; step: number; completed: GameLevel["objectives"] } | undefined;
  for (const s of remaining) {
    const sim = simulate(s.command);
    if (sim.useful) {
      found = { ...s, completed: sim.completed };
      break;
    }
  }
  if (!found) {
    // Off the usual path, for example after deleting a file: offer anything
    // that still completes an objective.
    const retry = [
      ...level.objectives.flatMap((o) => (o.command && !run.completed.includes(o.id) ? [o.command] : [])),
      ...level.solution,
    ];
    for (const [i, command] of retry.entries()) {
      const { completed } = simulate(command);
      if (completed.length) {
        found = { command, step: i, completed };
        break;
      }
    }
  }
  if (!found) return null;

  const tool = mainTool(found.command);
  if (!tool) return null;
  const open = level.objectives.filter((o) => !run.completed.includes(o.id));
  const target = found.completed[0] ?? open.find((o) => o.goal.type !== "calls") ?? open[0];
  const last = shell.history.at(-1);
  const sameTool = last !== undefined && mainTool(last)?.name === tool.name;
  return {
    kind: "command",
    command: found.command,
    tool: tool.name,
    label: describe(tool),
    why: tool.why,
    goal: target?.text ?? level.tagline,
    completesGoal: found.completed.length > 0,
    hint: found.completed[0]?.hint,
    options: sameTool ? [] : buildOptions(level, found.command, tool, found.step),
  };
}
