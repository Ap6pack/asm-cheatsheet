import { writeFileLines } from "../shell/fs";
import { err, fail, guard, info, type CommandHandler, type OutputLine, type ShellContext } from "../shell/types";
import type { WorldHost } from "../types";
import { findHost, findHostByIp, inCidr, isUnderRoot, normaliseHostInput, resolve, scopeText } from "../world";
import { flagString, parseGoFlags, readTargets } from "./args";
import { scopeCheck, TOP_100 } from "./probe";

/**
 * World 4's tools: tlsx (certificates), gau (archived URLs), subzy
 * (subdomain takeover checks) and naabu (fast port scans).
 */

function save(ctx: ShellContext, file: string | undefined, lines: string[], stderr: OutputLine[]) {
  if (!file) return;
  const problem = writeFileLines(ctx.state, file, lines, false);
  if (problem) stderr.push(err(`[ERR] ${problem}`));
}

/** -l file, or a comma list, or stdin: the way ProjectDiscovery tools take input. */
function listInput(ctx: ShellContext, list?: string, targets?: string) {
  const fromFile = list !== undefined && ctx.state.files[list] !== undefined;
  return readTargets(ctx, fromFile ? { file: list, targets } : { targets: [list, targets].filter(Boolean).join(",") || undefined });
}

// ---- tlsx ----

/** Does certificate name `pattern` (possibly *.x) cover `name`? */
function covers(pattern: string, name: string): boolean {
  if (pattern.startsWith("*.")) {
    const rest = pattern.slice(2);
    return name.endsWith(`.${rest}`) && !name.slice(0, -(rest.length + 1)).includes(".");
  }
  return pattern === name;
}

/** The certificate a host serves now: the most recent one it was issued. */
export function servedCertificate(host: WorldHost) {
  const certs = host.certificates ?? [];
  return certs.length ? certs[certs.length - 1] : undefined;
}

export function certificateIssues(host: WorldHost, now: Date): string[] {
  const cert = servedCertificate(host);
  if (!cert) return [];
  const names = cert.names ?? [host.name];
  const end = new Date(`${cert.issued}T00:00:00Z`).getTime() + (cert.days ?? 90) * 86400000;
  const issues: string[] = [];
  if (end < now.getTime()) issues.push("expired");
  if (cert.selfSigned) issues.push("self-signed");
  if (!names.some((n) => covers(n, host.name))) issues.push("mismatched");
  return issues;
}

const servesTls = (host: WorldHost) =>
  (host.http?.scheme === "https" && !host.http.port) || (host.ports ?? []).some((p) => p.port === 443);

export const tlsx: CommandHandler = (args, ctx) => {
  const parsed = parseGoFlags(args, {
    u: { value: true, aliases: ["host"] },
    l: { value: true, aliases: ["list"] },
    san: {},
    cn: {},
    so: {},
    expired: {},
    "self-signed": { aliases: ["ss"] },
    mismatched: { aliases: ["mm"] },
    "resp-only": { aliases: ["ro"] },
    silent: {},
    o: { value: true, aliases: ["output"] },
    p: { value: true, aliases: ["port"] },
    nc: { aliases: ["no-color"] },
  });
  if ("error" in parsed) return fail(`[FTL] Could not read flags: ${parsed.error}`);
  const input = listInput(ctx, flagString(parsed, "l"), flagString(parsed, "u"));
  if ("error" in input) return fail(`[FTL] Could not read input: ${input.error}`);
  if (input.targets.length === 0) return fail("tlsx needs hosts: -u host, -l hosts.txt, or pipe them in (subfinder ... | tlsx)", 1, "info");

  const world = ctx.world;
  const port = flagString(parsed, "p") ?? "443";
  const has = (f: string) => parsed.flags.has(f);
  const checks = (["expired", "self-signed", "mismatched"] as const).filter(has);
  const respOnly = has("resp-only");
  const out: string[] = [];
  const found = new Set<string>();
  for (const raw of input.targets) {
    const name = normaliseHostInput(raw.split(/\s+/)[0]);
    const host = findHost(world, name);
    if (!host || !isUnderRoot(world, name) || resolve(world, name).nxdomain || !servesTls(host) || port !== "443") continue;
    const cert = servedCertificate(host);
    if (!cert) continue;
    const names = cert.names ?? [host.name];
    const issues = certificateIssues(host, ctx.now).filter((i) => (checks as readonly string[]).includes(i));
    ctx.events.push({ type: "tls", host: host.name, issues });
    if (has("san") || has("cn")) for (const n of names) if (n !== host.name && findHost(world, n)) found.add(n);
    if (checks.length && issues.length === 0) continue;
    if (respOnly) {
      const values = [...(has("cn") ? [names[0]] : []), ...(has("san") ? names : []), ...(has("so") && cert.org ? [cert.org] : [])];
      for (const v of values) if (!out.includes(v)) out.push(v);
      continue;
    }
    const parts = [`${name}:${port}`];
    if (has("san")) parts.push(`[${names.join(",")}]`);
    if (has("cn")) parts.push(`[${names[0]}]`);
    if (has("so") && cert.org) parts.push(`[${cert.org}]`);
    for (const i of issues) parts.push(`[${i}]`);
    out.push(parts.join(" "));
  }
  if (found.size) ctx.events.push({ type: "discover", hosts: [...found], via: "tls" });
  const stderr: OutputLine[] = [];
  if (!has("silent")) stderr.push(err("[INF] Current tlsx version v1.1.8 (latest)"));
  save(ctx, flagString(parsed, "o"), out, stderr);
  return { stdout: out, stderr, exitCode: 0 };
};

// ---- gau ----

export const gau: CommandHandler = (args, ctx) => {
  let subs = false;
  let blacklist: string[] = [];
  let output: string | undefined;
  const domains: string[] = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    const [flag, inline] = a.split("=", 2);
    const value = () => inline ?? args[++i] ?? "";
    if (flag === "--subs") subs = true;
    else if (flag === "--blacklist" || flag === "--b") blacklist = value().split(",").map((e) => e.trim().replace(/^\./, "")).filter(Boolean);
    else if (flag === "--o" || flag === "--output") output = value();
    else if (["--providers", "--threads", "--from", "--to", "--mc", "--fc", "--timeout", "--retries"].includes(flag)) value();
    else if (flag === "--verbose" || flag === "--fp" || flag === "--json") continue;
    else if (a.startsWith("-")) return fail(`Error: unknown flag: ${flag}`);
    else domains.push(a);
  }
  if (domains.length === 0 && ctx.stdin) domains.push(...ctx.stdin.map((l) => l.trim()).filter(Boolean));
  if (domains.length === 0) return fail("gau needs a domain: gau example.example, or pipe domains in", 1, "info");

  const world = ctx.world;
  const stderr: OutputLine[] = [];
  const out: string[] = [];
  const found = new Set<string>();
  for (const d of domains.map(normaliseHostInput)) {
    if (!isUnderRoot(world, d)) {
      stderr.push(info(`sim: this simulated internet only contains ${scopeText(world)}.`));
      continue;
    }
    for (const url of world.archive ?? []) {
      const host = normaliseHostInput(url);
      if (!(host === d || (subs && host.endsWith(`.${d}`)))) continue;
      const ext = /\.([a-z0-9]+)(?:[?#]|$)/i.exec(url.replace(/^[a-z]+:\/\/[^/]+/i, ""))?.[1]?.toLowerCase();
      if (ext && blacklist.includes(ext)) continue;
      if (!out.includes(url)) out.push(url);
      const live = findHost(world, host);
      if (live && !resolve(world, host).nxdomain) found.add(live.name);
    }
  }
  if (found.size) ctx.events.push({ type: "discover", hosts: [...found], via: "archive" });
  if (output) {
    const problem = writeFileLines(ctx.state, output, out, false);
    if (problem) return fail(problem);
    return { stdout: [], stderr, exitCode: 0 };
  }
  return { stdout: out, stderr, exitCode: 0 };
};

// ---- subzy ----

export const subzy: CommandHandler = (args, ctx) => {
  const [mode, ...rest] = args;
  if (mode !== "run") return fail(["Usage:", "  subzy run [flags]", "", "Flags:", "  --target string    Comma separated list of domains", "  --targets string   File containing the list of subdomains", "  --hide_fails       Don't display failed results"], mode ? 1 : 0);
  let targetsFile: string | undefined;
  let target: string | undefined;
  let hideFails = false;
  let output: string | undefined;
  for (let i = 0; i < rest.length; i++) {
    const [flag, inline] = rest[i].split("=", 2);
    const value = () => inline ?? rest[++i] ?? "";
    if (flag === "--targets") targetsFile = value();
    else if (flag === "--target") target = value();
    else if (flag === "--hide_fails") hideFails = true;
    else if (flag === "--output") output = value();
    else if (["--concurrency", "--timeout"].includes(flag)) value();
    else if (flag === "--https" || flag === "--verify_ssl" || flag === "--vuln") continue;
    else return fail(`Error: unknown flag: ${flag}`);
  }
  if (!targetsFile && !target) return fail("subzy run needs --targets subs.txt or --target a.example,b.example", 1, "info");
  const input = readTargets(ctx, { file: targetsFile, targets: target });
  if ("error" in input) return fail(`open ${targetsFile}: no such file or directory`);

  const world = ctx.world;
  const out: string[] = [];
  const vulnerable: string[] = [];
  for (const raw of input.targets) {
    const name = normaliseHostInput(raw);
    const host = findHost(world, name);
    if (host) ctx.events.push({ type: "resolve", host: host.name });
    const res = resolve(world, name);
    if (!host || res.nxdomain) {
      if (!hideFails) out.push(`[ HTTP ERROR ]  -  ${name}`);
      continue;
    }
    if (host.takeover && res.cname) {
      const id = `takeover:${host.takeover.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
      ctx.events.push({ type: "vuln", host: host.name, id, severity: "high" });
      const line = `[  VULNERABLE  ]  -  ${name}  [ ${host.takeover} ] [ ${res.cname} ]`;
      out.push(line);
      vulnerable.push(line);
    } else if (!hideFails) out.push(`[ NOT VULNERABLE ]  -  ${name}`);
  }
  const stderr: OutputLine[] = [
    err(`[ * ] Loaded ${input.targets.length} targets`),
    err(`[ * ] Concurrent requests: 10 | Hide fails: ${hideFails}`),
  ];
  if (output) save(ctx, output, vulnerable, stderr);
  return { stdout: out, stderr, exitCode: 0 };
};

// ---- naabu ----

export const naabu: CommandHandler = (args, ctx) => {
  const parsed = parseGoFlags(args, {
    host: { value: true },
    l: { value: true, aliases: ["list"] },
    p: { value: true, aliases: ["port"] },
    tp: { value: true, aliases: ["top-ports"] },
    ec: { aliases: ["exclude-cdn"] },
    silent: {},
    o: { value: true, aliases: ["output"] },
    rate: { value: true },
    c: { value: true },
    nc: { aliases: ["no-color"] },
  });
  if ("error" in parsed) return fail(`[FTL] Could not read flags: ${parsed.error}`);
  const input = listInput(ctx, flagString(parsed, "l"), flagString(parsed, "host"));
  if ("error" in input) return fail(`[FTL] Could not read input: ${input.error}`);
  if (input.targets.length === 0) return fail("naabu needs targets: -host a.example, -list hosts.txt, or pipe them in", 1, "info");

  const portSpec = flagString(parsed, "p");
  const top = flagString(parsed, "tp") ?? "100";
  let wanted: ((p: number) => boolean) | null;
  if (portSpec) {
    if (portSpec === "-") wanted = () => true;
    else {
      const ports = portSpec.split(",").flatMap((p) => {
        const [s, e] = p.split("-").map(Number);
        return e ? Array.from({ length: e - s + 1 }, (_, k) => s + k) : [s];
      });
      wanted = (p) => ports.includes(p);
    }
  } else wanted = top === "100" ? (p) => TOP_100.has(p) : () => true;

  const world = ctx.world;
  const stderr: OutputLine[] = [];
  const out: string[] = [];
  const silent = parsed.flags.has("silent");
  if (!silent) stderr.push(err("[INF] Current naabu version 2.3.3 (latest)"), err("[INF] Running CONNECT scan with non root privileges"));
  const seen = new Set<string>();
  for (const raw of input.targets) {
    const value = normaliseHostInput(raw.split(/\s+/)[0]);
    const isIp = /^\d+\.\d+\.\d+\.\d+$/.test(value);
    const host = isIp ? findHostByIp(world, value) : findHost(world, value);
    if (!host || resolve(world, host.name).nxdomain || seen.has(host.name)) continue;
    seen.add(host.name);
    const blocked = scopeCheck(ctx, host, "naabu");
    if (blocked) { stderr.push(blocked); continue; }
    const ips = resolve(world, host.name).addresses;
    const cdn = (world.providers ?? []).find((p) => p.type !== "cloud" && ips.some((ip) => inCidr(ip, p.cidr)));
    let allowed = wanted;
    if (cdn) {
      if (!parsed.flags.has("ec")) {
        ctx.state.scopeBlocks.push(host.name);
        ctx.events.push({ type: "scope-block", host: host.name });
        stderr.push(guard(`scope-guard: ${host.name} is behind ${cdn.name} (${cdn.type}). A full port scan would hit ${cdn.name}'s edge, not the client. Add -exclude-cdn (-ec) to check only 80 and 443. Skipped.`));
        continue;
      }
      allowed = (p) => (p === 80 || p === 443) && wanted!(p);
    }
    ctx.events.push({ type: "scan", host: host.name });
    const open = (host.ports ?? []).filter((p) => allowed!(p.port));
    for (const p of open) out.push(`${isIp ? value : host.name}:${p.port}`);
    if (!silent) stderr.push(err(`[INF] Found ${open.length} ports on host ${host.name} (${ips[0] ?? value})`));
  }
  save(ctx, flagString(parsed, "o"), out, stderr);
  return { stdout: out, stderr, exitCode: 0 };
};


