import { readFileLines } from "../shell/fs";
import type { ShellContext } from "../shell/types";

/**
 * Flag parsing in the style of ProjectDiscovery's tools (goflags): long
 * names with a single dash, `-flag value` or `-flag=value`, and an error for
 * anything undefined, worded the way those tools word it.
 */

export interface FlagDef {
  /** The flag takes a value. Repeats are joined with commas. */
  value?: boolean;
  aliases?: string[];
}

export type FlagSpec = Record<string, FlagDef>;

export interface ParsedFlags {
  flags: Map<string, string | true>;
  positionals: string[];
}

export function parseGoFlags(
  args: string[],
  spec: FlagSpec
): ParsedFlags | { error: string } {
  const lookup = new Map<string, string>();
  for (const [name, def] of Object.entries(spec)) {
    lookup.set(name, name);
    for (const alias of def.aliases ?? []) lookup.set(alias, name);
  }

  const flags = new Map<string, string | true>();
  const positionals: string[] = [];
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (!arg.startsWith("-") || arg === "-") {
      positionals.push(arg);
      continue;
    }
    let body = arg.replace(/^--?/, "");
    let inline: string | undefined;
    const eq = body.indexOf("=");
    if (eq !== -1) {
      inline = body.slice(eq + 1);
      body = body.slice(0, eq);
    }
    const canonical = lookup.get(body);
    if (!canonical) return { error: `flag provided but not defined: -${body}` };
    if (spec[canonical].value) {
      const value = inline ?? args[++i];
      if (value === undefined) return { error: `flag needs an argument: -${body}` };
      const previous = flags.get(canonical);
      flags.set(
        canonical,
        typeof previous === "string" ? `${previous},${value}` : value
      );
    } else {
      flags.set(canonical, true);
    }
  }
  return { flags, positionals };
}

export function flagString(parsed: ParsedFlags, name: string): string | undefined {
  const v = parsed.flags.get(name);
  return typeof v === "string" ? v : undefined;
}

/** Comma- or space-separated targets from a flag value. */
export function splitTargets(value: string): string[] {
  return value
    .split(/[,\s]+/)
    .map((t) => t.trim())
    .filter(Boolean);
}

/**
 * The input list a tool works on: a file named by a list flag, targets named
 * by a single-target flag, or lines piped into it.
 */
export function readTargets(
  ctx: ShellContext,
  options: { file?: string; targets?: string }
): { targets: string[] } | { error: string } {
  const targets: string[] = [];
  if (options.targets) targets.push(...splitTargets(options.targets));
  if (options.file) {
    const read = readFileLines(ctx.state, options.file);
    if ("error" in read) return { error: read.error };
    targets.push(...read.lines.map((l) => l.trim()).filter(Boolean));
  }
  if (!options.file && !options.targets && ctx.stdin) {
    targets.push(...ctx.stdin.map((l) => l.trim()).filter(Boolean));
  }
  return { targets };
}

/**
 * Short options in the getopt style coreutils use: clusters (`-vxF`), values
 * attached or separate (`-n5`, `-n 5`), `--` to end options, and long
 * aliases mapped onto letters.
 */
export function parseShortOpts(
  args: string[],
  config: {
    /** Letters that take a value. */
    withValue?: string;
    /** "--long" → letter. */
    long?: Record<string, string>;
  }
): { opts: Map<string, string[]>; operands: string[] } | { error: string } {
  const withValue = config.withValue ?? "";
  const opts = new Map<string, string[]>();
  const operands: string[] = [];
  const add = (letter: string, value: string) => {
    opts.set(letter, [...(opts.get(letter) ?? []), value]);
  };

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === "--") {
      operands.push(...args.slice(i + 1));
      break;
    }
    if (arg.startsWith("--")) {
      const [name, inline] = arg.slice(2).split("=", 2);
      const letter = config.long?.[name];
      if (!letter) return { error: `unrecognized option '--${name}'` };
      if (withValue.includes(letter)) {
        const value = inline ?? args[++i];
        if (value === undefined) return { error: `option '--${name}' requires an argument` };
        add(letter, value);
      } else {
        add(letter, "");
      }
      continue;
    }
    if (!arg.startsWith("-") || arg === "-") {
      operands.push(arg);
      continue;
    }
    for (let j = 1; j < arg.length; j++) {
      const letter = arg[j];
      if (withValue.includes(letter)) {
        const rest = arg.slice(j + 1);
        const value = rest !== "" ? rest : args[++i];
        if (value === undefined) return { error: `option requires an argument -- '${letter}'` };
        add(letter, value);
        break;
      }
      add(letter, "");
    }
  }
  return { opts, operands };
}
