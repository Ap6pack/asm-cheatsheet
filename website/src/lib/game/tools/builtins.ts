import { HOME, resolvePath } from "../shell/fs";
import { fail, ok, type CommandHandler } from "../shell/types";
import { formatDateCommand, formatLsTime } from "../world";

/** Shell builtins and the small utilities around them. */

export const ls: CommandHandler = (args, ctx) => {
  const long = args.some((a) => /^-[a-zA-Z]*l/.test(a));
  const all = args.some((a) => /^-[a-zA-Z]*a/.test(a));
  const named = args.filter((a) => !a.startsWith("-"));
  const files = ctx.state.files;
  let names = Object.keys(files).sort();
  const stderr = [];
  if (named.length) {
    const wanted: string[] = [];
    for (const n of named) {
      const p = resolvePath(n);
      if (p.kind === "file" && files[p.name] !== undefined) wanted.push(p.name);
      else if (n === "." || n === HOME || n === "~") wanted.push(...names);
      else stderr.push({ text: `ls: cannot access '${n}': No such file or directory`, kind: "err" as const });
    }
    names = wanted;
  }
  if (all && !named.length) names = [".", "..", ...names];
  if (!long) return { stdout: names.length ? [names.join("  ")] : [], stderr, exitCode: stderr.length ? 2 : 0 };
  const when = formatLsTime(ctx.now);
  const rows = names.map((n) => {
    const seed = ctx.state.seedFiles.includes(n);
    const size = files[n]?.length ?? 4096;
    const mode = n === "." || n === ".." ? "drwxr-xr-x" : seed ? "-r--r--r--" : "-rw-r--r--";
    return `${mode} 1 analyst analyst ${String(size).padStart(6)} ${when} ${n}`;
  });
  return { stdout: [`total ${rows.length * 4}`, ...rows], stderr, exitCode: stderr.length ? 2 : 0 };
};

export const rm: CommandHandler = (args, ctx) => {
  const names = args.filter((a) => !a.startsWith("-"));
  if (!names.length) return fail("rm: missing operand");
  const stderr = [];
  for (const n of names) {
    const p = resolvePath(n);
    if (p.kind !== "file" || ctx.state.files[p.name] === undefined) {
      stderr.push({ text: `rm: cannot remove '${n}': No such file or directory`, kind: "err" as const });
    } else if (ctx.state.seedFiles.includes(p.name)) {
      stderr.push({ text: `rm: cannot remove '${n}': Permission denied (case files are read-only)`, kind: "err" as const });
    } else {
      delete ctx.state.files[p.name];
    }
  }
  return { stdout: [], stderr, exitCode: stderr.length ? 1 : 0 };
};

export const clear: CommandHandler = () => ({ ...ok(), clear: true });

export const history: CommandHandler = (_args, ctx) =>
  ok(ctx.state.history.map((h, i) => `${String(i + 1).padStart(5)}  ${h}`));

export const pwd: CommandHandler = () => ok([HOME]);
export const whoami: CommandHandler = () => ok(["analyst"]);
export const hostname: CommandHandler = () => ok(["asm-lab"]);
export const date: CommandHandler = (_args, ctx) => ok([formatDateCommand(ctx.now)]);

export const env: CommandHandler = (_args, ctx) =>
  ok(Object.entries(ctx.state.env).map(([k, v]) => `${k}=${v}`));

export const exportCmd: CommandHandler = (args, ctx) => {
  for (const a of args) {
    const m = /^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/.exec(a);
    if (m) ctx.state.env[m[1]] = m[2];
    else if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(a)) return fail(`export: \`${a}': not a valid identifier`);
  }
  return ok();
};

export const sudo: CommandHandler = (_args, ctx) => {
  ctx.events.push({ type: "easter-egg", id: "sudo" });
  return fail([
    "[sudo] password for analyst: ",
    "analyst is not in the sudoers file. This incident will be reported.",
  ]);
};

export const exit: CommandHandler = (_args, ctx) => {
  ctx.events.push({ type: "easter-egg", id: "exit" });
  return fail("logout? Not yet: the attack surface won't map itself.", 0, "info");
};

export const cd: CommandHandler = (args) =>
  args.length === 0 || args[0] === "~" || args[0] === HOME || args[0] === "."
    ? ok()
    : fail(`cd: ${args[0]}: No such file or directory (everything lives in ${HOME})`);
