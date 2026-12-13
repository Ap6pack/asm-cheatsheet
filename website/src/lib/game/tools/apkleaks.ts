import { writeFileLines } from "../shell/fs";
import { err, fail, type CommandHandler, type OutputLine } from "../shell/types";
import { findHost, normaliseHostInput, stableBetween } from "../world";

/**
 * World 11's tool: apkleaks, which decompiles an Android app and greps it for
 * URLs, IP addresses and secrets. What each APK holds is in `world.apps`.
 */
export const apkleaks: CommandHandler = (args, ctx) => {
  let file: string | undefined;
  let output: string | undefined;
  let json = false;
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === "-f" || a === "--file") file = args[++i];
    else if (a === "-o" || a === "--output") output = args[++i];
    else if (a === "--json") json = true;
    else if (a === "-p" || a === "--pattern" || a === "-a" || a === "--args") i++;
    else if (a === "-h" || a === "--help") {
      return fail(["usage: apkleaks [-h] -f FILE [-o OUTPUT] [-p PATTERN] [-a ARGS] [--json]", "", "  -f FILE, --file FILE  APK file to scanning"], 0, "info");
    } else return fail([`usage: apkleaks [-h] -f FILE [-o OUTPUT] [-p PATTERN] [-a ARGS] [--json]`, `apkleaks: error: unrecognized arguments: ${a}`], 2);
  }
  if (!file) return fail(["usage: apkleaks [-h] -f FILE [-o OUTPUT] [-p PATTERN] [-a ARGS] [--json]", "apkleaks: error: the following arguments are required: -f/--file"], 2);
  const name = file.replace(/^\.\//, "").replace(/^~\//, "");
  const app = ctx.world.apps?.find((a) => a.file === name);
  if (!app) {
    return fail(ctx.state.files[name] === undefined ? `It's not a file: ${file}` : `It's not a valid APK file: ${file}`, 1);
  }
  const sections: [string, string[]][] = [
    ["IP_Address", app.ips ?? []],
    ["Generic_Secret", (app.secrets ?? []).map((s) => `${s.name} = "${s.value}"`)],
    ["LinkFinder", app.urls],
  ];
  const results: string[] = [];
  for (const [label, items] of sections) {
    if (items.length === 0) continue;
    results.push(`[${label}]`, ...items.map((i) => `- ${i}`), "");
  }
  const found = [...new Set(app.urls.map((u) => normaliseHostInput(u)).filter((h) => findHost(ctx.world, h)))];
  if (found.length) ctx.events.push({ type: "discover", hosts: found, via: "app" });
  const saved = output ?? `/tmp/apkleaks-${stableBetween(app.file, 10000000, 99999999).toString(16)}.txt`;
  const stderr: OutputLine[] = [];
  if (output) {
    const body = json
      ? [JSON.stringify({ package: app.package, results: sections.filter(([, v]) => v.length).map(([name, matches]) => ({ name, matches })) })]
      : results;
    const problem = writeFileLines(ctx.state, output, body, false);
    if (problem) stderr.push(err(problem));
  }
  return {
    stdout: [
      "** Decompiling APK...",
      `** Scanning against '${app.package}'`,
      "",
      ...results,
      `** Results saved into '${saved}'.`,
    ],
    stderr,
    exitCode: 0,
  };
};
