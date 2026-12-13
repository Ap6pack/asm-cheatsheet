import { readFileLines, writeFileLines } from "../shell/fs";
import {
  fail,
  info,
  ok,
  type CommandHandler,
  type OutputLine,
  type ShellContext,
} from "../shell/types";
import { parseShortOpts } from "./args";

/**
 * The text utilities analysts pipe tool output through: cat, grep, wc, sort,
 * uniq, cut, head, tail, echo and tee. Behaviour follows GNU coreutils for
 * the options supported here.
 */

function checkLetters(
  tool: string,
  opts: Map<string, string[]>,
  allowed: string
): string | null {
  for (const letter of opts.keys()) {
    if (!allowed.includes(letter)) return `${tool}: invalid option -- '${letter}'`;
  }
  return null;
}

function nothingPiped(tool: string) {
  return fail(
    `${tool} is waiting for input, but nothing was piped in. Name a file, or pipe output into it: cat subs.txt | ${tool} ...`,
    1,
    "info"
  );
}

/** Read named files (or stdin when none, or for "-"), keeping errors. */
function readInputs(
  tool: string,
  ctx: ShellContext,
  operands: string[]
): { sources: { name: string; lines: string[] }[]; errors: OutputLine[] } | null {
  const errors: OutputLine[] = [];
  if (operands.length === 0) {
    if (ctx.stdin === null) return null;
    return { sources: [{ name: "(standard input)", lines: ctx.stdin }], errors };
  }
  const sources: { name: string; lines: string[] }[] = [];
  for (const operand of operands) {
    if (operand === "-") {
      sources.push({ name: "(standard input)", lines: ctx.stdin ?? [] });
      continue;
    }
    const read = readFileLines(ctx.state, operand);
    if ("error" in read) errors.push({ text: `${tool}: ${read.error}`, kind: "err" });
    else sources.push({ name: operand, lines: read.lines });
  }
  return { sources, errors };
}

export const cat: CommandHandler = (args, ctx) => {
  const parsed = parseShortOpts(args, { long: { number: "n" } });
  if ("error" in parsed) return fail(`cat: ${parsed.error}`);
  const bad = checkLetters("cat", parsed.opts, "n");
  if (bad) return fail(bad);
  const input = readInputs("cat", ctx, parsed.operands);
  if (!input) return nothingPiped("cat");
  for (const s of input.sources) {
    if (s.name !== "(standard input)") ctx.events.push({ type: "read", file: s.name.replace(/^(\.\/|~\/)/, "") });
  }
  const lines = input.sources.flatMap((s) => s.lines);
  const out = parsed.opts.has("n")
    ? lines.map((l, i) => `${String(i + 1).padStart(6, " ")}\t${l}`)
    : lines;
  return { stdout: out, stderr: input.errors, exitCode: input.errors.length ? 1 : 0 };
};

export const echo: CommandHandler = (args) => {
  let words = args;
  let interpret = false;
  while (words[0] === "-n" || words[0] === "-e") {
    if (words[0] === "-e") interpret = true;
    words = words.slice(1);
  }
  const text = words.join(" ");
  return ok(interpret ? text.split("\\n") : [text]);
};

/** Convert a POSIX basic regular expression to a JavaScript one. */
function breToJs(pattern: string): string {
  let out = "";
  for (let i = 0; i < pattern.length; i++) {
    const c = pattern[i];
    if (c === "\\" && i + 1 < pattern.length) {
      const next = pattern[i + 1];
      out += "|+?(){}".includes(next) ? next : `\\${next}`;
      i++;
    } else if ("|+?(){}".includes(c)) {
      out += `\\${c}`;
    } else {
      out += c;
    }
  }
  return out;
}

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export const grep: CommandHandler = (args, ctx) => {
  const parsed = parseShortOpts(args, {
    withValue: "efm",
    long: {
      "ignore-case": "i",
      "invert-match": "v",
      count: "c",
      "line-regexp": "x",
      "word-regexp": "w",
      "fixed-strings": "F",
      "extended-regexp": "E",
      "only-matching": "o",
      "line-number": "n",
      quiet: "q",
      regexp: "e",
      file: "f",
      "max-count": "m",
    },
  });
  if ("error" in parsed) return fail(`grep: ${parsed.error}`, 2);
  const { opts } = parsed;
  const bad = checkLetters("grep", opts, "ivcxwFEGonhHqsefm");
  if (bad) return fail(bad, 2);

  const operands = [...parsed.operands];
  const patterns: string[] = [...(opts.get("e") ?? [])];
  for (const file of opts.get("f") ?? []) {
    const read = readFileLines(ctx.state, file);
    if ("error" in read) return fail(`grep: ${read.error}`, 2);
    patterns.push(...read.lines);
  }
  if (!opts.has("e") && !opts.has("f")) {
    const first = operands.shift();
    if (first === undefined) {
      return fail(
        ["Usage: grep [OPTION]... PATTERNS [FILE]...", "Try 'grep --help' for more information."],
        2
      );
    }
    patterns.push(first);
  }

  const ignoreCase = opts.has("i");
  const fixed = opts.has("F");
  const extended = opts.has("E");
  const whole = opts.has("x");
  const word = opts.has("w");

  let regexes: RegExp[];
  try {
    regexes = patterns.map((p) => {
      let source = fixed ? escapeRegex(p) : extended ? p : breToJs(p);
      if (whole) source = `^(?:${source})$`;
      else if (word) source = `\\b(?:${source})\\b`;
      return new RegExp(source, ignoreCase ? "gi" : "g");
    });
  } catch {
    return fail("grep: Invalid regular expression", 2);
  }

  const input = readInputs("grep", ctx, operands);
  if (!input) return nothingPiped("grep");

  const invert = opts.has("v");
  const prefixNames = (input.sources.length > 1 || opts.has("H")) && !opts.has("h");
  const maxCount = opts.has("m") ? Number(opts.get("m")!.at(-1)) : Infinity;
  const out: string[] = [];
  let selectedAny = false;

  for (const source of input.sources) {
    let count = 0;
    for (const [index, line] of source.lines.entries()) {
      if (count >= maxCount) break;
      const matched = regexes.some((re) => {
        re.lastIndex = 0;
        return re.test(line);
      });
      if (matched === invert) continue;
      count++;
      selectedAny = true;
      if (opts.has("q") || opts.has("c")) continue;
      const prefix =
        (prefixNames ? `${source.name}:` : "") +
        (opts.has("n") ? `${index + 1}:` : "");
      if (opts.has("o") && !invert) {
        for (const re of regexes) {
          re.lastIndex = 0;
          for (const m of line.matchAll(re)) {
            if (m[0] !== "") out.push(`${prefix}${m[0]}`);
          }
        }
      } else {
        out.push(`${prefix}${line}`);
      }
    }
    if (opts.has("c") && !opts.has("q")) {
      out.push(prefixNames ? `${source.name}:${count}` : String(count));
    }
  }

  return {
    stdout: opts.has("q") ? [] : out,
    stderr: input.errors,
    exitCode: input.errors.length ? 2 : selectedAny ? 0 : 1,
  };
};

export const wc: CommandHandler = (args, ctx) => {
  const parsed = parseShortOpts(args, {
    long: { lines: "l", words: "w", bytes: "c", chars: "m" },
  });
  if ("error" in parsed) return fail(`wc: ${parsed.error}`);
  const bad = checkLetters("wc", parsed.opts, "lwcm");
  if (bad) return fail(bad);
  const input = readInputs("wc", ctx, parsed.operands);
  if (!input) return nothingPiped("wc");

  const wanted = ["l", "w", "c", "m"].filter((l) => parsed.opts.has(l));
  const columns = wanted.length ? wanted : ["l", "w", "c"];
  const count = (lines: string[]) => {
    const text = lines.length ? `${lines.join("\n")}\n` : "";
    return {
      l: lines.length,
      w: text.split(/\s+/).filter(Boolean).length,
      c: new TextEncoder().encode(text).length,
      m: text.length,
    } as Record<string, number>;
  };

  const rows = input.sources.map((s) => ({ name: s.name, counts: count(s.lines) }));
  if (rows.length > 1) {
    const total: Record<string, number> = { l: 0, w: 0, c: 0, m: 0 };
    for (const r of rows) for (const k of Object.keys(total)) total[k] += r.counts[k];
    rows.push({ name: "total", counts: total });
  }
  const fromStdin = parsed.operands.length === 0;
  const width =
    fromStdin && columns.length > 1
      ? 7
      : Math.max(...rows.flatMap((r) => columns.map((c) => String(r.counts[c]).length)));
  const out = rows.map((r) => {
    const nums = columns.map((c) =>
      columns.length === 1 && fromStdin ? String(r.counts[c]) : String(r.counts[c]).padStart(width, " ")
    );
    return fromStdin ? nums.join(" ") : `${nums.join(" ")} ${r.name}`;
  });
  return { stdout: out, stderr: input.errors, exitCode: input.errors.length ? 1 : 0 };
};

export const sort: CommandHandler = (args, ctx) => {
  const parsed = parseShortOpts(args, {
    withValue: "kt",
    long: { unique: "u", reverse: "r", "numeric-sort": "n", "ignore-case": "f" },
  });
  if ("error" in parsed) return fail(`sort: ${parsed.error}`, 2);
  const bad = checkLetters("sort", parsed.opts, "urnfkt");
  if (bad) return fail(bad, 2);
  const input = readInputs("sort", ctx, parsed.operands);
  if (!input) return nothingPiped("sort");

  const separator = parsed.opts.get("t")?.at(-1);
  const keyField = parsed.opts.has("k")
    ? Number.parseInt(parsed.opts.get("k")!.at(-1)!, 10)
    : null;
  const keyOf = (line: string) => {
    let key = line;
    if (keyField && keyField > 0) {
      const fields = separator !== undefined ? line.split(separator) : line.trim().split(/\s+/);
      key = fields.slice(keyField - 1).join(separator ?? " ");
    }
    return parsed.opts.has("f") ? key.toLowerCase() : key;
  };
  const numeric = parsed.opts.has("n");
  const compare = (a: string, b: string) => {
    const ka = keyOf(a);
    const kb = keyOf(b);
    if (numeric) {
      const diff = (Number.parseFloat(ka) || 0) - (Number.parseFloat(kb) || 0);
      if (diff !== 0) return diff;
    }
    return ka < kb ? -1 : ka > kb ? 1 : 0;
  };

  let lines = input.sources.flatMap((s) => s.lines).sort(compare);
  if (parsed.opts.has("r")) lines.reverse();
  if (parsed.opts.has("u")) {
    lines = lines.filter((l, i) => i === 0 || compare(lines[i - 1], l) !== 0);
  }
  return { stdout: lines, stderr: input.errors, exitCode: input.errors.length ? 2 : 0 };
};

export const uniq: CommandHandler = (args, ctx) => {
  const parsed = parseShortOpts(args, {
    long: { count: "c", repeated: "d", unique: "u", "ignore-case": "i" },
  });
  if ("error" in parsed) return fail(`uniq: ${parsed.error}`);
  const bad = checkLetters("uniq", parsed.opts, "cdui");
  if (bad) return fail(bad);
  const input = readInputs("uniq", ctx, parsed.operands.slice(0, 1));
  if (!input) return nothingPiped("uniq");

  const same = (a: string, b: string) =>
    parsed.opts.has("i") ? a.toLowerCase() === b.toLowerCase() : a === b;
  const groups: { line: string; count: number }[] = [];
  for (const line of input.sources.flatMap((s) => s.lines)) {
    const last = groups[groups.length - 1];
    if (last && same(last.line, line)) last.count++;
    else groups.push({ line, count: 1 });
  }
  const out = groups
    .filter((g) => (parsed.opts.has("d") ? g.count > 1 : true))
    .filter((g) => (parsed.opts.has("u") ? g.count === 1 : true))
    .map((g) => (parsed.opts.has("c") ? `${String(g.count).padStart(7, " ")} ${g.line}` : g.line));
  return { stdout: out, stderr: input.errors, exitCode: input.errors.length ? 1 : 0 };
};

function parseFieldList(list: string): ((n: number) => boolean) | null {
  const parts = list.split(",");
  const tests: ((n: number) => boolean)[] = [];
  for (const part of parts) {
    const m = /^(\d*)(-?)(\d*)$/.exec(part);
    if (!m || (m[1] === "" && m[3] === "")) return null;
    const start = m[1] ? Number(m[1]) : 1;
    const end = m[2] ? (m[3] ? Number(m[3]) : Infinity) : start;
    if (start < 1) return null;
    tests.push((n) => n >= start && n <= end);
  }
  return (n) => tests.some((t) => t(n));
}

export const cut: CommandHandler = (args, ctx) => {
  const parsed = parseShortOpts(args, {
    withValue: "df",
    long: { delimiter: "d", fields: "f", "only-delimited": "s" },
  });
  if ("error" in parsed) return fail(`cut: ${parsed.error}`);
  const bad = checkLetters("cut", parsed.opts, "dfs");
  if (bad) return fail(bad);
  const fieldList = parsed.opts.get("f")?.at(-1);
  if (!fieldList) {
    return fail(["cut: you must specify a list of bytes, characters, or fields", "Try 'cut --help' for more information."]);
  }
  const wantField = parseFieldList(fieldList);
  if (!wantField) return fail(`cut: invalid field value '${fieldList}'`);
  const delimiter = parsed.opts.get("d")?.at(-1) ?? "\t";
  if (delimiter.length !== 1) return fail("cut: the delimiter must be a single character");
  const input = readInputs("cut", ctx, parsed.operands);
  if (!input) return nothingPiped("cut");

  const out: string[] = [];
  for (const line of input.sources.flatMap((s) => s.lines)) {
    if (!line.includes(delimiter)) {
      if (!parsed.opts.has("s")) out.push(line);
      continue;
    }
    out.push(
      line
        .split(delimiter)
        .filter((_, i) => wantField(i + 1))
        .join(delimiter)
    );
  }
  return { stdout: out, stderr: input.errors, exitCode: input.errors.length ? 1 : 0 };
};

function headTail(tool: "head" | "tail"): CommandHandler {
  return (args, ctx) => {
    // "-5" is shorthand for "-n 5"; tail also takes "+N" via "-n +N".
    const normalised = args.map((a) => (/^-\d+$/.test(a) ? `-n${a.slice(1)}` : a));
    const parsed = parseShortOpts(normalised, { withValue: "n", long: { lines: "n" } });
    if ("error" in parsed) return fail(`${tool}: ${parsed.error}`);
    const bad = checkLetters(tool, parsed.opts, "nqv");
    if (bad) return fail(bad);
    const raw = parsed.opts.get("n")?.at(-1) ?? "10";
    const fromStart = tool === "tail" && raw.startsWith("+");
    const n = Number.parseInt(raw.replace(/^\+/, ""), 10);
    if (Number.isNaN(n) || n < 0) return fail(`${tool}: invalid number of lines: '${raw}'`);
    const input = readInputs(tool, ctx, parsed.operands);
    if (!input) return nothingPiped(tool);

    const take = (lines: string[]) =>
      tool === "head"
        ? lines.slice(0, n)
        : fromStart
          ? lines.slice(Math.max(n - 1, 0))
          : n === 0
            ? []
            : lines.slice(-n);
    const headers = input.sources.length > 1 && !parsed.opts.has("q");
    const out: string[] = [];
    input.sources.forEach((s, i) => {
      if (headers) {
        if (i > 0) out.push("");
        out.push(`==> ${s.name} <==`);
      }
      out.push(...take(s.lines));
    });
    return { stdout: out, stderr: input.errors, exitCode: input.errors.length ? 1 : 0 };
  };
}

export const head = headTail("head");
export const tail = headTail("tail");

/** GNU base64: encode (wrapped at 76 columns) or decode with -d. ASCII text only. */
export const base64: CommandHandler = (args, ctx) => {
  const decode = args.some((a) => a === "-d" || a === "--decode" || /^-[a-z]*d/.test(a));
  const operands = args.filter((a) => !a.startsWith("-") || a === "-");
  const input = readInputs("base64", ctx, operands);
  if (!input) return nothingPiped("base64");
  if (input.errors.length) return { stdout: [], stderr: input.errors, exitCode: 1 };
  const lines = input.sources.flatMap((s) => s.lines);
  if (decode) {
    const text = lines.join("").replace(/\s+/g, "");
    if (!/^[A-Za-z0-9+/]*={0,2}$/.test(text) || text.length % 4 === 1) return fail("base64: invalid input");
    let decoded: string;
    try {
      decoded = atob(text);
    } catch {
      return fail("base64: invalid input");
    }
    const out = decoded.split("\n");
    if (out[out.length - 1] === "") out.pop();
    return { stdout: out, stderr: [], exitCode: 0 };
  }
  const encoded = btoa(lines.length ? `${lines.join("\n")}\n` : "");
  return { stdout: encoded.match(/.{1,76}/g) ?? [], stderr: [], exitCode: 0 };
};

export const tee: CommandHandler = (args, ctx) => {
  const parsed = parseShortOpts(args, { long: { append: "a" } });
  if ("error" in parsed) return fail(`tee: ${parsed.error}`);
  const bad = checkLetters("tee", parsed.opts, "a");
  if (bad) return fail(bad);
  if (ctx.stdin === null) return nothingPiped("tee");
  const errors: OutputLine[] = [];
  for (const file of parsed.operands) {
    const problem = writeFileLines(ctx.state, file, ctx.stdin, parsed.opts.has("a"));
    if (problem) errors.push({ text: `tee: ${problem}`, kind: "err" });
  }
  if (parsed.operands.length === 0) {
    errors.push(info("tee copies its input to files: name one, e.g. tee subs.txt"));
  }
  return { stdout: ctx.stdin, stderr: errors, exitCode: errors.length ? 1 : 0 };
};
