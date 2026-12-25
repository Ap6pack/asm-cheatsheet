import type { GameEvent, ShellState } from "../shell";
import { TOOL_CATALOG } from "../tools/catalog";

/** What the agent sends when the player's command finishes and the prompt returns. */
export interface CommandReport {
  type: "command";
  command: string;
  exit: number;
  events?: GameEvent[];
  files?: Record<string, string>;
}

const RECON = new Set(TOOL_CATALOG.filter((t) => !t.basic).map((t) => t.name));

/** The most recon tools joined by pipes in one part of a command line, for the pipeline objective. */
export function pipedTools(command: string): string[] {
  const chains: string[][] = [[""]];
  let quote = "";
  for (let i = 0; i < command.length; i++) {
    const c = command[i];
    const chain = chains[chains.length - 1];
    if (c === "\\" && quote !== "'") {
      chain[chain.length - 1] += c + (command[++i] ?? "");
      continue;
    }
    if (quote) {
      if (c === quote) quote = "";
    } else if (c === "'" || c === '"') quote = c;
    else if (c === "|" && command[i + 1] === "|") {
      i++;
      chains.push([""]);
      continue;
    } else if (c === ";" || c === "\n" || (c === "&" && command[i + 1] === "&")) {
      if (c === "&") i++;
      chains.push([""]);
      continue;
    } else if (c === "|") {
      if (command[i + 1] === "&") i++;
      chain.push("");
      continue;
    }
    chain[chain.length - 1] += c;
  }
  const used = chains.map((chain) =>
    chain.flatMap((stage) => {
      const words = stage.trim().split(/\s+/).filter((w) => !/^([A-Za-z_]\w*=|(time|sudo|do|then|\{|\()$)/.test(w));
      const name = words[0]?.split("/").at(-1);
      return name && RECON.has(name) ? [name] : [];
    })
  );
  return used.reduce((a, b) => (b.length > a.length ? b : a), []);
}

/** Turn a report into what `runCommand` returns for the built-in terminal, so scoring is the same. */
export function applyReport(
  prev: ShellState,
  report: CommandReport
): { state: ShellState; events: GameEvent[] } {
  const events = [...(report.events ?? [])];
  const piped = pipedTools(report.command);
  if (piped.length >= 2) events.push({ type: "pipeline", tools: piped });
  const blocked = events.flatMap((e) => (e.type === "scope-block" ? [e.host] : []));
  return {
    state: {
      ...prev,
      files: report.files ?? prev.files,
      history: [...prev.history, report.command],
      commandCount: prev.commandCount + 1,
      scopeBlocks: [...prev.scopeBlocks, ...blocked],
    },
    events,
  };
}
