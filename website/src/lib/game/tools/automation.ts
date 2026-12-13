import { readFileLines } from "../shell/fs";
import { err, fail, info, type CommandHandler, type OutputLine } from "../shell/types";
import { findHost, isUnderRoot, normaliseHostInput, passiveSubdomains, resolve, rootFor, scopeText, stableHash, notOurs } from "../world";

/**
 * World 6's tools, for running ASM on a schedule: `sleep` moves the world's
 * clock on a day, `bash` runs a script, `crontab` schedules one, `bbot` runs
 * many recon modules at once and `notify` sends alerts.
 */

const pad2 = (n: number) => String(n).padStart(2, "0");

// ---- sleep ----

/** "1d" → 1, "24h" → 1, "86400" → 1, "5" → 0. */
function daysIn(spec: string): number | null {
  const m = /^(\d+(?:\.\d+)?)([smhd]?)$/.exec(spec);
  if (!m) return null;
  const seconds = Number(m[1]) * { "": 1, s: 1, m: 60, h: 3600, d: 86400 }[m[2] as "" | "s" | "m" | "h" | "d"];
  return Math.floor(seconds / 86400);
}

/** The command part of a cron line: after the five schedule fields, or after @daily and friends. */
export function cronCommand(line: string): string | null {
  const t = line.trim();
  if (!t || t.startsWith("#")) return null;
  const at = /^@(daily|midnight|hourly|weekly|reboot)\s+(.+)$/.exec(t);
  if (at) return at[2];
  const fields = t.split(/\s+/);
  if (fields.length < 6) return null;
  if (!fields.slice(0, 5).every((f) => /^[\d*/,-]+$/.test(f))) return null;
  return fields.slice(5).join(" ");
}

export const sleep: CommandHandler = (args, ctx) => {
  if (args.length === 0) return fail("sleep: missing operand");
  const total = args.map(daysIn);
  if (total.some((d) => d === null)) return fail(`sleep: invalid time interval '${args.find((a) => daysIn(a) === null)}'`);
  const days = total.reduce<number>((s, d) => s + (d ?? 0), 0);
  if (days === 0) return { stdout: [], stderr: [], exitCode: 0 };
  const world = ctx.world;
  if (!world.days) return { stdout: [], stderr: [info("sim: time doesn't pass in this world. (Try it in World 6.)")], exitCode: 0 };
  const lines: OutputLine[] = [];
  for (let d = 0; d < days; d++) {
    if (ctx.state.day >= world.days) {
      lines.push(info(`sim: the review ends on day ${world.days}. Time stops here.`));
      break;
    }
    ctx.state.day += 1;
    const when = new Date(Date.parse(world.clock) + ctx.state.day * 86_400_000);
    lines.push(info(`── Day ${ctx.state.day} · ${when.toISOString().slice(0, 10)} ──────────────────────────`));
    const jobs = ctx.state.crontab.map(cronCommand).filter((c): c is string => !!c);
    if (jobs.length === 0) lines.push(info("   (no cron jobs: nothing ran overnight)"));
    for (const job of jobs) {
      lines.push(info(`cron[${4000 + ctx.state.day}]: (analyst) CMD (${job})`));
      const r = ctx.run(job);
      lines.push(...r.lines);
    }
  }
  return { stdout: [], stderr: lines, exitCode: 0 };
};

// ---- bash / sh ----

export const bash: CommandHandler = (args, ctx) => {
  if (args[0] === "-c") {
    if (!args[1]) return fail("bash: -c: option requires an argument", 2);
    const r = ctx.run(args[1]);
    return split(r.lines, r.exitCode);
  }
  const file = args.find((a) => !a.startsWith("-"));
  if (!file) return fail("sim: this shell runs scripts, not a nested shell. Try: bash pipeline.sh", 1, "info");
  const read = readFileLines(ctx.state, file);
  if ("error" in read) return fail(`bash: ${file}: No such file or directory`, 127);
  const lines: OutputLine[] = [];
  let exitCode = 0;
  for (const raw of read.lines) {
    const line = raw.trim();
    if (!line || line.startsWith("#") || /^set\s+-/.test(line)) continue;
    const r = ctx.run(line);
    lines.push(...r.lines);
    exitCode = r.exitCode;
  }
  return split(lines, exitCode);
};

/** Script output: what its commands printed to stdout stays pipeable. */
function split(lines: OutputLine[], exitCode: number) {
  return { stdout: lines.filter((l) => l.kind === "out").map((l) => l.text), stderr: lines.filter((l) => l.kind !== "out"), exitCode };
}

// ---- crontab ----

export const crontab: CommandHandler = (args, ctx) => {
  const user = "analyst";
  if (args.includes("-l")) {
    if (ctx.state.crontab.length === 0) return fail(`no crontab for ${user}`);
    return { stdout: [...ctx.state.crontab], stderr: [], exitCode: 0 };
  }
  if (args.includes("-r")) {
    ctx.state.crontab = [];
    return { stdout: [], stderr: [], exitCode: 0 };
  }
  if (args.includes("-e")) return fail("sim: there's no editor here. Pipe the entry in instead: echo '0 6 * * * bash pipeline.sh' | crontab -", 1, "info");
  const source = args.find((a) => !a.startsWith("-") || a === "-");
  if (!source) return fail(["usage: crontab [-u user] file", "       crontab [-u user] [ -e | -l | -r ]", "  (default operation is replace, per 1003.2)"]);
  let lines: string[];
  if (source === "-") {
    if (!ctx.stdin) return fail("sim: crontab - reads the entries from a pipe: echo '0 6 * * * bash pipeline.sh' | crontab -", 1, "info");
    lines = ctx.stdin;
  } else {
    const read = readFileLines(ctx.state, source);
    if ("error" in read) return fail(`crontab: can't open '${source}': No such file or directory`);
    lines = read.lines;
  }
  for (let i = 0; i < lines.length; i++) {
    const t = lines[i].trim();
    if (!t || t.startsWith("#")) continue;
    if (!cronCommand(t)) return fail([`"${source}":${i + 1}: bad minute`, "errors in crontab file, can't install."]);
  }
  ctx.state.crontab = lines.filter((l) => l.trim());
  return { stdout: [], stderr: [], exitCode: 0 };
};

// ---- notify ----

export const notify: CommandHandler = (args, ctx) => {
  let silent = false;
  let id = "asm-alerts";
  let dataFile: string | undefined;
  for (let i = 0; i < args.length; i++) {
    const a = args[i].replace(/^--/, "-");
    if (a === "-silent") silent = true;
    else if (a === "-id") id = args[++i] ?? id;
    else if (a === "-data" || a === "-i") dataFile = args[++i];
    else if (["-provider-config", "-pc", "-provider", "-p", "-char-limit", "-cl", "-delay", "-d", "-rate-limit", "-rl", "-msg-format", "-mf"].includes(a)) i++;
    else if (a === "-bulk" || a === "-v" || a === "-verbose" || a === "-nc") continue;
    else return fail(`[FTL] flag provided but not defined: ${args[i]}`);
  }
  let input = ctx.stdin;
  if (dataFile) {
    const read = readFileLines(ctx.state, dataFile);
    if ("error" in read) return fail(`[FTL] Could not read data file: ${read.error}`);
    input = read.lines;
  }
  if (!input) return fail("sim: notify sends what it reads from a pipe: ... | notify -silent", 1, "info");
  const lines = input.map((l) => l.trim()).filter(Boolean);
  const stderr: OutputLine[] = [];
  if (!silent) stderr.push(err("[INF] Current notify version v1.0.7 (latest)"));
  if (lines.length === 0) {
    stderr.push(info("sim: nothing new, so no alert. On a quiet day, silence is what a good pipeline sounds like."));
    return { stdout: [], stderr, exitCode: 0 };
  }
  ctx.events.push({ type: "notify", lines });
  stderr.push(info(`📣 slack #${id} ← ${lines.length} alert${lines.length === 1 ? "" : "s"}`));
  return { stdout: lines, stderr, exitCode: 0 };
};

// ---- bbot ----

const PRESETS = ["subdomain-enum", "web-basic", "spider", "cloud-enum", "email-enum"];
const PASSIVE_SOURCES = ["crt", "certspotter", "otx", "anubisdb", "hackertarget", "rapiddns"];
/** The words bbot's dnsbrute module tries in this simulation. */
export const BRUTE_WORDS = ["admin", "api", "backup", "beta", "dev", "files", "git", "grafana", "jenkins", "mail", "old", "staging", "test", "uat", "vpn"];

export const bbot: CommandHandler = (args, ctx) => {
  const targets: string[] = [];
  const presets: string[] = [];
  const required: string[] = [];
  const excluded: string[] = [];
  let silent = false;
  let yes = false;
  let mode: string | null = null;
  for (const a of args) {
    if (a.startsWith("-")) {
      mode = null;
      if (a === "-t" || a === "--targets") mode = "t";
      else if (a === "-p" || a === "--preset") mode = "p";
      else if (a === "-rf" || a === "--require-flags") mode = "rf";
      else if (a === "-ef" || a === "--exclude-flags") mode = "ef";
      else if (["-m", "--modules", "-f", "--flags", "-om", "--output-modules", "-n", "--name", "-o", "--output-dir", "-c", "--config", "-em", "--exclude-modules"].includes(a)) mode = "skip";
      else if (a === "-s" || a === "--silent") silent = true;
      else if (a === "-y" || a === "--yes") yes = true;
      else if (["-v", "--verbose", "-d", "--debug", "--allow-deadly", "--fast-mode"].includes(a)) continue;
      else return fail(`bbot: error: unrecognized arguments: ${a}`, 2);
      continue;
    }
    if (mode === "t") targets.push(...a.split(",").filter(Boolean));
    else if (mode === "p") presets.push(a);
    else if (mode === "rf") required.push(...a.split(","));
    else if (mode === "ef") excluded.push(...a.split(","));
  }
  if (targets.length === 0) return fail(["usage: bbot [-h] [-t TARGET [TARGET ...]] [-p [PRESET ...]] [-rf FLAG [FLAG ...]] [-ef FLAG [FLAG ...]] [-y] [-s]", "sim: try bbot -t example.example -p subdomain-enum -y"], 2);
  const unknown = presets.find((p) => !PRESETS.includes(p));
  if (unknown) return fail(`[ERRR] Could not find preset "${unknown}". Presets: ${PRESETS.join(", ")}`);
  if (presets.length === 0) presets.push("subdomain-enum");

  const world = ctx.world;
  const passiveOnly = required.includes("passive") || excluded.includes("active");
  const web = presets.includes("web-basic") && !passiveOnly;
  const brute = presets.includes("subdomain-enum") && !passiveOnly && !excluded.includes("aggressive");
  const stderr: OutputLine[] = [];
  if (!silent) {
    stderr.push(err("  ______  _____   ____ _______"), err(" |  ___ \\|  __ \\ / __ \\__   __|"), err(" | |___) | |__) | |  | | | |"), err(" |  ___ <|  __ <| |  | | | |"), err(" | |___) | |__) | |__| | | |"), err(" |______/|_____/ \\____/  |_|"), err(" BIGHUGE BLS OSINT TOOL v2.6.0"), err(""));
    stderr.push(err(`[INFO] Loaded presets: ${presets.join(", ")}${passiveOnly ? " (passive modules only)" : ""}`));
    if (!yes) stderr.push(info("sim: bbot asks you to confirm before it starts. -y answers yes for you, which is what scripts need."));
  }
  const out: string[] = [];
  const passive: string[] = [];
  const bruted: string[] = [];
  const scanName = ["jolly", "spicy", "brave", "gentle", "furious"][stableHash(targets.join()) % 5] + "_" + ["otter", "badger", "heron", "lynx", "marmot"][stableHash(`${targets.join()}x`) % 5];
  out.push(`[SCAN]\t${scanName} (SCAN:${(stableHash(scanName) >>> 0).toString(16).padStart(8, "0")})\tTARGET\t(in-scope, target)`);
  for (const raw of targets) {
    const target = normaliseHostInput(raw);
    if (!isUnderRoot(world, target) || rootFor(world, target) !== target) {
      stderr.push(info(`sim: give bbot the organisation's root domain. This simulated internet contains ${scopeText(world)}.`));
      continue;
    }
    out.push(`[DNS_NAME]\t${target}\tTARGET\t(a-record, in-scope, target)`);
    if (presets.includes("subdomain-enum")) {
      for (const name of passiveSubdomains(world, target)) {
        if (resolve(world, name).nxdomain) continue;
        passive.push(name);
        out.push(`[DNS_NAME]\t${name}\t${PASSIVE_SOURCES[stableHash(name) % PASSIVE_SOURCES.length]}\t(a-record, in-scope, subdomain)`);
      }
      if (brute) {
        for (const h of world.hosts) {
          const label = h.name.slice(0, -(target.length + 1));
          if (!h.name.endsWith(`.${target}`) || label.includes(".") || passive.includes(h.name) || !BRUTE_WORDS.includes(label) || resolve(world, h.name).nxdomain) continue;
          bruted.push(h.name);
          out.push(`[DNS_NAME]\t${h.name}\tdnsbrute\t(a-record, in-scope, subdomain)`);
        }
      }
    }
  }
  if (passive.length) ctx.events.push({ type: "discover", hosts: passive, via: "passive" });
  if (bruted.length) ctx.events.push({ type: "discover", hosts: bruted, via: "brute" });
  if (web) {
    for (const name of [...passive, ...bruted]) {
      const host = findHost(world, name);
      if (!host?.http || notOurs(world, host)) continue;
      const h = host.http;
      if (h.port) continue;
      ctx.events.push({ type: "probe", host: name });
      out.push(`[URL]\t${h.scheme}://${name}/\thttpx\t(in-scope, status-${h.status})`);
      for (const t of h.tech ?? []) out.push(`[TECHNOLOGY]\t{"host": "${name}", "technology": "${t.toLowerCase()}"}\twappalyzer\t(in-scope)`);
      out.push(`[HTTP_RESPONSE]\t{"url": "${h.scheme}://${name}/", "status_code": ${h.status}, "title": "${h.title}"}\thttpx\t(in-scope)`);
    }
  }
  if (!silent) {
    const finish = new Date(ctx.now.getTime() + 4 * 60_000);
    stderr.push(err(`[SUCC] ${scanName}: Scan completed in ${pad2(finish.getUTCMinutes() % 7 + 1)}m ${pad2(stableHash(scanName) % 60)}s with status FINISHED`));
  }
  return { stdout: out, stderr, exitCode: 0 };
};
