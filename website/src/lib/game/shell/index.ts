import type { GameWorld } from "../types";
import { dayView } from "../world";
import { cd, clear, date, env, exit, exportCmd, history, hostname, ls, pwd, rm, sudo, whoami } from "../tools/builtins";
import { TOOL_CATALOG, toolCard } from "../tools/catalog";
import { curl, jq, subfinder } from "../tools/discovery";
import { dig, dnsx } from "../tools/dns";
import { httpx, nmap } from "../tools/probe";
import { anew, asnmap, mapcidr, nuclei } from "../tools/infra";
import { alterx, cdncheck, katana, trufflehog } from "../tools/appsec";
import { gau, naabu, subzy, tlsx } from "../tools/expansion";
import { cloudEnum, cloudlist, ffuf, uncover } from "../tools/cloud";
import { bash, bbot, crontab, notify, sleep } from "../tools/automation";
import { dnsrecon, testssl, theHarvester } from "../tools/dnsmail";
import { shodan } from "../tools/shodan";
import { whois } from "../tools/whois";
import { subjs } from "../tools/subjs";
import { apkleaks } from "../tools/apkleaks";
import { npm } from "../tools/npm";
import { kubectl } from "../tools/kubectl";
import { crane } from "../tools/crane";
import { jwt } from "../tools/jwt";
import { zizmor } from "../tools/zizmor";
import { base64, cat, cut, echo, grep, head, sort, tail, tee, uniq, wc } from "../tools/text";
import { readFileLines, writeFileLines } from "./fs";
import { parseCommandLine } from "./parse";
import { fail, ok, type CommandHandler, type CommandResult, type GameEvent, type OutputLine, type ShellContext, type ShellState } from "./types";

export type { GameEvent, OutputLine, ShellState } from "./types";

const helpCmd: CommandHandler = (_args, ctx) => {
  const allowed = (name: string) => !ctx.state.allowedTools || ctx.state.allowedTools.includes(name);
  const asm = TOOL_CATALOG.filter((t) => !t.basic);
  const lines = ["ASM tools:"];
  for (const t of asm) {
    lines.push(allowed(t.name) ? `  ${t.name.padEnd(10)} ${t.summary}` : `  ${t.name.padEnd(10)} 🔒 locked`);
  }
  lines.push("", "Shell:", ...TOOL_CATALOG.filter((t) => t.basic).map((t) => `  ${t.name.padEnd(10)} ${t.summary}`));
  lines.push("", "Pipes (|) and redirects (> >> 2>/dev/null) work. Try: man subfinder");
  return ok(lines);
};

const manCmd: CommandHandler = (args, ctx) => {
  ctx.events.push({ type: "easter-egg", id: "rtfm" });
  if (!args[0]) return fail("What manual page do you want?\nFor example, try 'man subfinder'.".split("\n"));
  const card = toolCard(args[0]);
  if (!card) return fail(`No manual entry for ${args[0]}`);
  const kind = card.kind === "passive" ? "passive (target never sees you)" : card.kind === "active" ? "active (touches the target: stay in scope)" : "utility";
  return ok([
    `${card.name.toUpperCase()} — ${card.summary}`,
    "",
    `  Type:   ${kind}`,
    `  Noise:  ${"▮".repeat(card.noise)}${"▯".repeat(3 - card.noise)}`,
    `  Try:    ${card.example}`,
    ...(card.why ? ["", `  ${card.why}`] : []),
  ]);
};

export const COMMANDS: Record<string, CommandHandler> = {
  subfinder, httpx, dig, dnsx, nmap, curl, jq, anew, nuclei, asnmap, mapcidr,
  alterx, katana, trufflehog, cdncheck, tlsx, gau, subzy, naabu,
  cloud_enum: cloudEnum, uncover, ffuf, cloudlist,
  bbot, notify, crontab, bash, sh: bash, sleep,
  shodan, whois, subjs, apkleaks, zizmor, npm, kubectl, crane, jwt, dnsrecon, theHarvester, theharvester: theHarvester, "testssl.sh": testssl, testssl,
  cat, echo, grep, wc, sort, uniq, cut, head, tail, tee, base64,
  ls, rm, clear, history, pwd, whoami, hostname, date, env, export: exportCmd,
  sudo, exit, cd, help: helpCmd, man: manCmd,
};

/** Tools gated by level; everything else is always available. */
const GATED = new Set(TOOL_CATALOG.filter((t) => !t.basic).map((t) => t.name));
/** Other names a gated tool answers to. */
const ALIASES: Record<string, string> = { theharvester: "theHarvester", testssl: "testssl.sh" };
const UNGATED_EXTRA = new Set(["pwd", "whoami", "hostname", "date", "env", "export", "sudo", "exit", "cd"]);

export function createShellState(
  world: GameWorld,
  allowedTools: string[] | null = null,
  extraFiles: Record<string, string> = {},
  writable: string[] = [],
  startDay = 0
): ShellState {
  const files = { ...world.files, ...extraFiles };
  return {
    files,
    seedFiles: Object.keys(files).filter((f) => !writable.includes(f)),
    env: { HOME: "/home/analyst", USER: "analyst", SHELL: "/bin/bash", TARGET: world.rootDomain, ...world.env },
    history: [],
    commandCount: 0,
    scopeBlocks: [],
    allowedTools,
    day: startDay,
    crontab: [],
  };
}

export interface RunResult {
  lines: OutputLine[];
  state: ShellState;
  clear: boolean;
  events: GameEvent[];
  exitCode: number;
}

function cloneState(s: ShellState): ShellState {
  return {
    ...s,
    files: { ...s.files },
    seedFiles: [...s.seedFiles],
    env: { ...s.env },
    history: [...s.history],
    scopeBlocks: [...s.scopeBlocks],
    allowedTools: s.allowedTools ? [...s.allowedTools] : null,
    crontab: [...s.crontab],
  };
}

function levenshtein(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++)
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}

const EGGS: Record<string, string> = {
  hack: "This isn't a movie. Real recon is patient: subfinder first.",
  "rm -rf": "Nice try.",
  vim: "You're in a game, not an editor. (And you'd never get out.)",
  coffee: "☕ Bramblebean thanks you. Now find their shadow IT.",
};

/**
 * Run one command line against the world. Pure: the input state is not
 * modified; the new state comes back in the result.
 */
export function runCommand(world: GameWorld, prev: ShellState, input: string): RunResult {
  const state = cloneState(prev);
  const events: GameEvent[] = [];
  const trimmed = input.trim();
  const done = (lines: OutputLine[], exitCode: number, clearScreen = false): RunResult => ({ lines, state, clear: clearScreen, events, exitCode });
  if (!trimmed) return done([], 0);

  state.history.push(trimmed);
  state.commandCount += 1;

  const egg = Object.keys(EGGS).find((k) => trimmed === k || trimmed.startsWith(`${k} `) || (k === "rm -rf" && trimmed.startsWith(k)));
  if (egg) {
    events.push({ type: "easter-egg", id: egg.replace(/\W+/g, "-") });
    return done([{ text: EGGS[egg], kind: "info" }], 0);
  }

  const result = executeLine(world, state, trimmed, events, 0);
  return done(result.lines, result.exitCode, result.clear);
}

/** The in-world time: the start clock, plus a day per `sleep 1d`, plus a minute per command. */
export function worldNow(world: GameWorld, state: ShellState): Date {
  return new Date(Date.parse(world.clock) + state.day * 86_400_000 + state.commandCount * 60_000);
}

const MAX_SCRIPT_DEPTH = 3;

/**
 * Parse and run one command line in `state`, which it changes in place.
 * Tools see the world as it stands on the shell's current day. Scripts and
 * cron jobs call back in here through `ctx.run`.
 */
function executeLine(
  baseWorld: GameWorld,
  state: ShellState,
  trimmed: string,
  events: GameEvent[],
  depth: number
): { lines: OutputLine[]; exitCode: number; clear: boolean } {
  const done = (lines: OutputLine[], exitCode: number, clear = false) => ({ lines, exitCode, clear });
  const parsed = parseCommandLine(trimmed, state.env);
  if (!parsed.ok) return done([{ text: `bash: ${parsed.error}`, kind: "err" }], 2);

  // `VAR=value` on its own sets a shell variable.
  if (parsed.stages.length === 1) {
    const argv = parsed.stages[0].argv;
    if (argv.length > 0 && argv.every((a) => /^[A-Za-z_][A-Za-z0-9_]*=/.test(a))) {
      for (const a of argv) {
        const i = a.indexOf("=");
        state.env[a.slice(0, i)] = a.slice(i + 1);
      }
      return done([], 0);
    }
  }

  const screen: OutputLine[] = [];
  let pipe: string[] | null = null;
  let exitCode = 0;
  let clearScreen = false;
  const toolsUsed: string[] = [];

  for (let s = 0; s < parsed.stages.length; s++) {
    const stage = parsed.stages[s];
    const last = s === parsed.stages.length - 1;
    const [name, ...args] = stage.argv;
    if (!name) {
      screen.push({ text: "bash: syntax error near unexpected token `|'", kind: "err" });
      return done(screen, 2);
    }

    // Redirects for this stage.
    let stdin = pipe;
    let outFile: { target: string; append: boolean } | null = null;
    let errFile: { target: string; append: boolean } | null = null;
    let errToOut = false;
    let redirectError: string | null = null;
    for (const r of stage.redirects) {
      if (r.fd === 0) {
        const read = readFileLines(state, r.target);
        if ("error" in read) redirectError = `bash: ${read.error}`;
        else stdin = read.lines;
      } else if (r.fd === 1) outFile = { target: r.target, append: r.append };
      else if (r.target === "&1") errToOut = true;
      else errFile = { target: r.target, append: r.append };
    }
    if (redirectError) {
      screen.push({ text: redirectError, kind: "err" });
      pipe = [];
      exitCode = 1;
      continue;
    }

    let result: CommandResult;
    // ./script.sh runs the script, as bash script.sh would.
    const handler = name.startsWith("./") && name.length > 2 ? (a: string[], c: ShellContext) => bash([name.slice(2), ...a], c) : COMMANDS[name];
    if (!handler) {
      const close = Object.keys(COMMANDS).filter((c) => levenshtein(c, name) <= 2);
      result = fail(
        close.length ? [`${name}: command not found`, `Did you mean: ${close.slice(0, 3).join(", ")}?`] : `${name}: command not found (type help to see what's available)`,
        127
      );
    } else if (state.allowedTools && GATED.has(ALIASES[name] ?? name) && !state.allowedTools.includes(ALIASES[name] ?? name) && !UNGATED_EXTRA.has(name)) {
      result = fail(`${name}: 🔒 locked: not part of this level's toolkit. Type help to see what's available.`, 126, "info");
    } else {
      const ctx: ShellContext = {
        world: dayView(baseWorld, state.day),
        state,
        stdin,
        stdoutIsTerminal: last && !outFile,
        now: worldNow(baseWorld, state),
        commandLine: trimmed,
        events,
        depth,
        run: (line) => {
          if (depth >= MAX_SCRIPT_DEPTH) return { lines: [{ text: "bash: scripts nested too deeply", kind: "err" }], exitCode: 1 };
          const r = executeLine(baseWorld, state, line, events, depth + 1);
          return { lines: r.lines, exitCode: r.exitCode };
        },
      };
      result = handler(args, ctx);
      if (GATED.has(ALIASES[name] ?? name)) toolsUsed.push(ALIASES[name] ?? name);
    }

    if (result.clear) clearScreen = true;
    let stdout = result.stdout;
    let stderr = result.stderr;
    if (errToOut) {
      stdout = [...stdout, ...stderr.map((l) => l.text)];
      stderr = [];
    }
    if (errFile) {
      const problem = writeFileLines(state, errFile.target, stderr.map((l) => l.text), errFile.append);
      stderr = problem ? [{ text: `bash: ${problem}`, kind: "err" }] : [];
    }
    screen.push(...stderr);
    if (outFile) {
      const problem = writeFileLines(state, outFile.target, stdout, outFile.append);
      if (problem) screen.push({ text: `bash: ${problem}`, kind: "err" });
      stdout = [];
    }
    if (last) screen.push(...stdout.map((text) => ({ text, kind: "out" as const })));
    pipe = stdout;
    exitCode = result.exitCode;
  }

  if (toolsUsed.length >= 2) events.push({ type: "pipeline", tools: toolsUsed });
  return done(screen, exitCode, clearScreen);
}
