import { readFileLines, writeFileLines } from "../shell/fs";
import { err, fail, info, ok, type CommandHandler, type OutputLine } from "../shell/types";
import type { Severity, WorldFinding, WorldHost } from "../types";
import { findHost, inCidr, intToIp, isUnderRoot, normaliseHostInput, parseCidr, resolve, stableBetween } from "../world";
import { flagString, parseGoFlags, readTargets } from "./args";
import { scopeCheck } from "./probe";

/**
 * World 2's tools: asnmap and mapcidr for an organisation's own address
 * space, anew for change tracking, and nuclei for template scanning.
 */

// ---- asnmap ----

export const asnmap: CommandHandler = (args, ctx) => {
  const parsed = parseGoFlags(args, {
    org: { value: true },
    a: { value: true, aliases: ["asn"] },
    i: { value: true, aliases: ["ip"] },
    d: { value: true, aliases: ["domain"] },
    silent: {},
    o: { value: true, aliases: ["output"] },
    auth: {},
  });
  if ("error" in parsed) return fail(`[FTL] Could not read flags: ${parsed.error}`);
  const world = ctx.world;
  const blocks = world.netblocks ?? [];
  const org = flagString(parsed, "org");
  const asn = flagString(parsed, "a");
  const ip = flagString(parsed, "i");
  const domain = flagString(parsed, "d");
  if (!org && !asn && !ip && !domain) {
    return fail(`asnmap needs a target: -org "Company", -a AS64500, -i 203.0.113.10 or -d ${world.rootDomain}`, 1, "info");
  }

  let matched = blocks;
  if (org) matched = matched.filter((b) => b.org.toLowerCase().replace(/[-_]/g, " ").includes(org.toLowerCase().replace(/[-_]/g, " ")));
  if (asn) matched = matched.filter((b) => b.asn.toLowerCase() === asn.toLowerCase().replace(/^(?!as)/, "as"));
  if (ip) matched = matched.filter((b) => inCidr(ip, b.cidr));
  if (domain) {
    const addresses = resolve(world, normaliseHostInput(domain)).addresses;
    matched = matched.filter((b) => addresses.some((a) => inCidr(a, b.cidr)));
  }

  const stderr: OutputLine[] = [];
  if (!parsed.flags.has("silent")) {
    stderr.push(info("sim: the real asnmap needs a free ProjectDiscovery API key (set it once with asnmap -auth)."));
    stderr.push(err(`[INF] Found ${matched.length} range${matched.length === 1 ? "" : "s"}`));
  }
  if (org && matched.length === 0) stderr.push(info(`sim: try the organisation's name as registries list it, e.g. -org "${blocks[0]?.org ?? "Example"}"`));
  const out = matched.map((b) => b.cidr);
  const file = flagString(parsed, "o");
  if (file) {
    const problem = writeFileLines(ctx.state, file, out, false);
    if (problem) stderr.push(err(`[ERR] ${problem}`));
  }
  return { stdout: out, stderr, exitCode: 0 };
};

// ---- mapcidr ----

const MAX_IPS = 4096;

export const mapcidr: CommandHandler = (args, ctx) => {
  const parsed = parseGoFlags(args, {
    cidr: { value: true, aliases: ["cl", "list"] },
    silent: {},
    o: { value: true, aliases: ["output"] },
  });
  if ("error" in parsed) return fail(`[FTL] Could not read flags: ${parsed.error}`);
  const value = flagString(parsed, "cidr");
  // -cidr takes a range or a file of ranges; with neither, read stdin.
  let ranges: string[];
  if (value && !parseCidr(value) && !value.includes(",")) {
    const read = readFileLines(ctx.state, value);
    if ("error" in read) return fail(`[FTL] ${read.error}`);
    ranges = read.lines;
  } else {
    const input = readTargets(ctx, { targets: value });
    if ("error" in input) return fail(`[FTL] ${input.error}`);
    ranges = input.targets;
  }
  if (ranges.length === 0) return fail("mapcidr needs a range: -cidr 203.0.113.0/24, or pipe ranges in (asnmap ... | mapcidr)", 1, "info");
  const out: string[] = [];
  for (const r of ranges) {
    const range = parseCidr(r);
    if (!range) return fail(`[FTL] ${r} is not a valid CIDR`);
    if (out.length + range.size > MAX_IPS) return fail(`sim: that's more than ${MAX_IPS} addresses; split the range up.`, 1, "info");
    for (let n = 0; n < range.size; n++) out.push(intToIp(range.start + n));
  }
  const stderr: OutputLine[] = [];
  const file = flagString(parsed, "o");
  if (file) {
    const problem = writeFileLines(ctx.state, file, out, false);
    if (problem) stderr.push(err(`[ERR] ${problem}`));
    return { stdout: [], stderr, exitCode: 0 };
  }
  return { stdout: out, stderr, exitCode: 0 };
};

// ---- anew ----

/** Append lines from stdin that the file doesn't have yet, and print only those. */
export const anew: CommandHandler = (args, ctx) => {
  const quiet = args.includes("-q");
  const dry = args.includes("-d");
  const file = args.find((a) => !a.startsWith("-"));
  if (!file) return fail("usage: anew [-q] [-d] <file>   e.g. subfinder -d example.com -silent | anew subs.txt");
  if (!ctx.stdin) return fail("anew reads new lines from a pipe: subfinder ... | anew subs.txt", 1, "info");
  const existing = readFileLines(ctx.state, file);
  const have = new Set("error" in existing ? [] : existing.lines.map((l) => l.trim()));
  const fresh: string[] = [];
  for (const line of ctx.stdin) {
    const t = line.trim();
    if (!t || have.has(t)) continue;
    have.add(t);
    fresh.push(line);
  }
  if (!dry && fresh.length) {
    const problem = writeFileLines(ctx.state, file, fresh, true);
    if (problem) return fail(problem);
  }
  return ok(quiet ? [] : fresh);
};

// ---- nuclei ----

const SEVERITIES: Severity[] = ["info", "low", "medium", "high", "critical"];
const MISSING_HEADERS = ["content-security-policy", "permissions-policy", "referrer-policy"];

interface Match {
  id: string;
  severity: Severity;
  url: string;
  tags: string[];
}

/** Everything nuclei's default templates report for a host: its findings plus the usual info noise. */
function matchesFor(host: WorldHost): Match[] {
  const http = host.http!;
  const base = `${http.scheme}://${host.name}`;
  const findings: Match[] = (host.findings ?? []).map((f: WorldFinding) => ({
    id: f.id,
    severity: f.severity,
    url: `${base}${f.path ?? ""}`,
    tags: f.tags,
  }));
  const tech: Match[] = (http.tech ?? []).map((t) => ({
    id: `tech-detect:${t.split(":")[0].toLowerCase().replace(/\s+/g, "-")}`,
    severity: "info",
    url: base,
    tags: ["tech"],
  }));
  const headers: Match[] = MISSING_HEADERS.map((h) => ({
    id: `http-missing-security-headers:${h}`,
    severity: "info",
    url: base,
    tags: ["misconfig", "headers"],
  }));
  return [...findings, ...tech, ...headers];
}

export const nuclei: CommandHandler = (args, ctx) => {
  const parsed = parseGoFlags(args, {
    u: { value: true, aliases: ["target"] },
    l: { value: true, aliases: ["list"] },
    s: { value: true, aliases: ["severity"] },
    tags: { value: true },
    id: { value: true, aliases: ["template-id"] },
    t: { value: true, aliases: ["templates"] },
    silent: {},
    nc: { aliases: ["no-color"] },
    o: { value: true, aliases: ["output"] },
    rl: { value: true, aliases: ["rate-limit"] },
    c: { value: true, aliases: ["concurrency"] },
  });
  if ("error" in parsed) return fail(`[FTL] Could not read flags: ${parsed.error}`);
  if (parsed.flags.has("t")) {
    return fail("sim: template paths aren't simulated. Filter with -id CVE-2023-22527, -tags cve or -s critical,high instead.", 1, "info");
  }
  const input = readTargets(ctx, { file: flagString(parsed, "l"), targets: flagString(parsed, "u") });
  if ("error" in input) return fail(`[FTL] Could not read input: ${input.error}`);
  if (input.targets.length === 0) return fail("nuclei needs targets: -u https://host, -l live.txt, or pipe them in (httpx ... | nuclei)", 1, "info");

  const list = (name: string) => flagString(parsed, name)?.split(",").map((v) => v.trim().toLowerCase()).filter(Boolean);
  const severities = list("s");
  const bad = severities?.find((s) => !SEVERITIES.includes(s as Severity));
  if (bad) return fail(`[FTL] Could not read flags: invalid severity "${bad}" (use info, low, medium, high or critical)`);
  const tags = list("tags");
  const ids = list("id");

  const world = ctx.world;
  const stderr: OutputLine[] = [];
  const silent = parsed.flags.has("silent");
  const out: string[] = [];
  const hosts: WorldHost[] = [];
  for (const raw of input.targets) {
    // httpx output may carry [status] [title] columns after the URL.
    const name = normaliseHostInput(raw.split(/\s+/)[0]);
    const host = findHost(world, name);
    if (!host || !isUnderRoot(world, name) || resolve(world, name).nxdomain || !host.http) continue;
    if (hosts.includes(host)) continue;
    const blocked = scopeCheck(ctx, host, "nuclei");
    if (blocked) {
      stderr.push(blocked);
      continue;
    }
    hosts.push(host);
  }
  let matches = 0;
  for (const host of hosts) {
    ctx.events.push({ type: "probe", host: host.name });
    for (const m of matchesFor(host)) {
      if (severities && !severities.includes(m.severity)) continue;
      if (tags && !m.tags.some((t) => tags.includes(t))) continue;
      if (ids && !ids.includes(m.id.split(":")[0].toLowerCase())) continue;
      ctx.events.push({ type: "vuln", host: host.name, id: m.id, severity: m.severity });
      // Network templates (tagged "network") talk to a service port, not a URL.
      const service = m.tags.includes("network") ? (host.ports ?? []).find((p) => p.port !== 80 && p.port !== 443) : undefined;
      out.push(service ? `[${m.id}] [network] [${m.severity}] ${host.name}:${service.port}` : `[${m.id}] [http] [${m.severity}] ${m.url}`);
      matches++;
    }
  }
  if (!silent) {
    stderr.unshift(
      err("[INF] Current nuclei version: v3.3.7"),
      err(`[INF] Targets loaded for current scan: ${hosts.length}`)
    );
    stderr.push(err(`[INF] Scan completed in ${stableBetween(ctx.commandLine, 4, 59)}s. ${matches} matches found.`));
  }
  const file = flagString(parsed, "o");
  if (file) {
    const problem = writeFileLines(ctx.state, file, out, false);
    if (problem) stderr.push(err(`[ERR] ${problem}`));
  }
  return { stdout: out, stderr, exitCode: 0 };
};
