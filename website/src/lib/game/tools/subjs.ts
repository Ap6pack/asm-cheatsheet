import { fail, info, type CommandHandler, type OutputLine } from "../shell/types";
import { findHost, isUnderRoot, normaliseHostInput, resolve, scopeText } from "../world";
import { flagString, parseGoFlags, readTargets } from "./args";

/**
 * World 10's tool: subjs, which fetches each page it's given and prints the
 * JavaScript files the page loads (every <script src>), third-party ones
 * included. Like the real tool, it reads URLs from stdin or -i.
 */
export const subjs: CommandHandler = (args, ctx) => {
  const parsed = parseGoFlags(args, {
    i: { value: true },
    c: { value: true },
    t: { value: true },
    ua: { value: true },
  });
  if ("error" in parsed) return fail(`flag provided but not defined: ${parsed.error}`, 2);
  const input = readTargets(ctx, { file: flagString(parsed, "i") });
  if ("error" in input) return fail(`open ${flagString(parsed, "i")}: no such file or directory`);
  if (input.targets.length === 0) {
    return fail("subjs reads URLs from stdin or -i: echo https://www.example.example | subjs", 1, "info");
  }
  const world = ctx.world;
  const out: string[] = [];
  const stderr: OutputLine[] = [];
  const found = new Set<string>();
  for (const raw of input.targets) {
    const name = normaliseHostInput(raw);
    if (!isUnderRoot(world, name)) {
      stderr.push(info(`sim: only ${scopeText(world)} exist in this simulation.`));
      continue;
    }
    const host = findHost(world, name);
    if (!host?.http || resolve(world, name).nxdomain) continue;
    ctx.events.push({ type: "probe", host: host.name });
    const origin = `${host.http.scheme}://${host.name}${host.http.port ? `:${host.http.port}` : ""}`;
    for (const script of host.scripts ?? []) {
      const url = script.src.startsWith("/") ? `${origin}${script.src}` : script.src;
      if (!out.includes(url)) out.push(url);
      const target = normaliseHostInput(url);
      if (target !== host.name && findHost(world, target)) found.add(target);
    }
  }
  if (found.size) ctx.events.push({ type: "discover", hosts: [...found], via: "crawl" });
  return { stdout: out, stderr, exitCode: 0 };
};
