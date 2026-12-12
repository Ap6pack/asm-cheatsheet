import { readFileLines, writeFileLines } from "../shell/fs";
import { err, fail, info, type CommandHandler, type OutputLine, type ShellContext } from "../shell/types";
import type { WorldHost } from "../types";
import { bucketSuffix, findHost, inCidr, isUnderRoot, resolve, rootFor, scopeText, stableBetween } from "../world";
import { pageBody } from "./discovery";
import { servedCertificate } from "./expansion";
import { flagString, parseGoFlags } from "./args";
import { scopeCheck } from "./probe";

/**
 * World 5's tools: cloud_enum (storage buckets by keyword), uncover (search
 * engines that already scanned the internet), ffuf (content discovery) and
 * cloudlist (inventory from the cloud providers' own APIs).
 */

function save(ctx: ShellContext, file: string | undefined, lines: string[], stderr: OutputLine[]) {
  if (!file) return;
  const problem = writeFileLines(ctx.state, file, lines, false);
  if (problem) stderr.push(err(`[ERR] ${problem}`));
}

// ---- cloud_enum ----

const CLOUD_ENUM_HELP = [
  "usage: cloud_enum [-h] (-k KEYWORD | -kf KEYFILE) [-m MUTATIONS] [-b BRUTE] [-t THREADS] [-l LOGFILE] [-qs]",
  "                  [--disable-aws] [--disable-azure] [--disable-gcp]",
  "",
  "Multi-cloud OSINT tool. Enumerate public resources in AWS, Azure, and Google Cloud.",
];

const PROVIDER_SECTIONS = [
  { provider: "aws", title: "Amazon Web Services" },
  { provider: "azure", title: "Microsoft Azure" },
  { provider: "gcp", title: "Google Cloud" },
] as const;

export const cloudEnum: CommandHandler = (args, ctx) => {
  const keywords: string[] = [];
  const disabled = new Set<string>();
  let logfile: string | undefined;
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    const value = () => args[++i] ?? "";
    if (a === "-h" || a === "--help") return { stdout: CLOUD_ENUM_HELP, stderr: [], exitCode: 0 };
    if (a === "-k" || a === "--keyword") keywords.push(value());
    else if (a === "-kf" || a === "--keyfile") {
      const name = value();
      const read = readFileLines(ctx.state, name);
      if ("error" in read) return fail(`[!] Cannot access keyword file: ${name}`);
      keywords.push(...read.lines.map((l) => l.trim()).filter(Boolean));
    } else if (a === "-l" || a === "--logfile") logfile = value();
    else if (["-m", "--mutations", "-b", "--brute", "-t", "--threads", "-ns", "--nameserver"].includes(a)) value();
    else if (a === "--disable-aws") disabled.add("aws");
    else if (a === "--disable-azure") disabled.add("azure");
    else if (a === "--disable-gcp") disabled.add("gcp");
    else if (a === "-qs" || a === "--quickscan") continue;
    else return fail([CLOUD_ENUM_HELP[0], `cloud_enum: error: unrecognized arguments: ${a}`], 2);
  }
  const words = keywords.map((k) => k.toLowerCase()).filter(Boolean);
  if (words.length === 0) return fail([CLOUD_ENUM_HELP[0], "cloud_enum: error: one of the arguments -k/--keyword -kf/--keyfile is required"], 2);

  const world = ctx.world;
  const out: string[] = [`Keywords:    ${words.join(", ")}`, ""];
  const found: string[] = [];
  for (const section of PROVIDER_SECTIONS) {
    if (disabled.has(section.provider)) continue;
    out.push("++++++++++++++++++++++++++", `      ${section.title.toLowerCase()} checks`, "++++++++++++++++++++++++++", "");
    const buckets = world.hosts.filter(
      (h) => h.cloud?.provider === section.provider && words.some((w) => h.name.slice(0, -bucketSuffix(section.provider).length).includes(w))
    );
    const kind = section.provider === "aws" ? "S3 Bucket" : section.provider === "azure" ? "Storage Account" : "Google Bucket";
    out.push(`[+] Checking for ${section.provider === "azure" ? "Azure Storage Accounts" : section.provider === "aws" ? "S3 buckets" : "Google buckets"}`);
    for (const h of buckets) {
      const c = h.cloud!;
      found.push(h.name);
      ctx.events.push({ type: "probe", host: h.name });
      if (section.provider === "azure") {
        out.push(`    HTTP-OK Storage Account: http://${h.name}/`);
        if (c.access === "public" && c.container) {
          out.push(`    OPEN AZURE CONTAINER: http://${h.name}/${c.container}/`);
          for (const f of c.files ?? []) out.push(`      ->http://${h.name}/${c.container}/${f}`);
        }
      } else if (c.access === "public") {
        out.push(`    OPEN ${section.provider === "aws" ? "S3 BUCKET" : "GOOGLE BUCKET"}: http://${h.name}/`);
        out.push("      FILES:");
        for (const f of c.files ?? []) out.push(`      ->http://${h.name}/${f}`);
      } else out.push(`    Protected ${kind}: http://${h.name}/`);
    }
    out.push(`[+] Checks completed in ${stableBetween(`${section.provider}${words.join()}`, 3, 19)}.${stableBetween(words.join(), 100, 999)} seconds`, "");
  }
  if (found.length) ctx.events.push({ type: "discover", hosts: found, via: "cloud" });
  const stderr: OutputLine[] = [];
  if (world.hosts.every((h) => !h.cloud)) stderr.push(info("sim: no cloud storage exists in this world."));
  save(ctx, logfile, out.filter((l) => /OPEN|Protected|HTTP-OK|->/.test(l)).map((l) => l.trim()), stderr);
  return { stdout: out, stderr, exitCode: 0 };
};

// ---- uncover ----

/** The port a search engine would have indexed the host's main service on. */
function indexedPort(host: WorldHost): number | undefined {
  if (host.http) return host.http.port ?? (host.http.scheme === "https" ? 443 : 80);
  return host.ports?.[0]?.port;
}

/** One `field:"value"` filter of a Shodan/Censys-style query. */
function matches(world: ShellContext["world"], host: WorldHost, field: string, value: string): boolean {
  const v = value.toLowerCase();
  const cert = servedCertificate(host);
  const addresses = resolve(world, host.name).addresses;
  switch (field) {
    case "ssl":
      return !!cert && ((cert.org ?? "").toLowerCase().includes(v) || (cert.names ?? [host.name]).some((n) => n.includes(v)));
    case "ssl.cert.subject.cn":
    case "ssl.cert.subject.o":
      return !!cert && (field.endsWith(".o") ? (cert.org ?? "").toLowerCase().includes(v) : (cert.names ?? [host.name])[0] === v);
    case "hostname":
      return host.name === v || host.name.endsWith(`.${v}`);
    case "http.title":
    case "title":
      return !!host.http?.title.toLowerCase().includes(v);
    case "port":
      return indexedPort(host) === Number(v) || (host.ports ?? []).some((p) => p.port === Number(v));
    case "net":
      return addresses.some((ip) => inCidr(ip, value));
    case "org":
      return (world.netblocks ?? []).some((b) => b.org.toLowerCase().includes(v) && addresses.some((ip) => inCidr(ip, b.cidr)));
    default:
      return false;
  }
}

export const uncover: CommandHandler = (args, ctx) => {
  const parsed = parseGoFlags(args, {
    q: { value: true, aliases: ["query"] },
    e: { value: true, aliases: ["engine"] },
    f: { value: true, aliases: ["field"] },
    l: { value: true, aliases: ["limit"] },
    silent: {},
    o: { value: true, aliases: ["output"] },
    nc: { aliases: ["no-color"] },
  });
  if ("error" in parsed) return fail(`[FTL] Could not read flags: ${parsed.error}`);
  const queries = [flagString(parsed, "q"), ...(ctx.stdin ?? [])].map((q) => q?.trim()).filter((q): q is string => !!q);
  if (queries.length === 0) return fail(`uncover needs a query: uncover -q 'ssl:"Example Corp"' -e shodan,censys`, 1, "info");
  const format = flagString(parsed, "f") ?? "ip:port";

  const world = ctx.world;
  const stderr: OutputLine[] = [];
  if (!parsed.flags.has("silent")) {
    stderr.push(err("[INF] Current uncover version v1.0.9 (latest)"), err(`[INF] Running uncover query against: ${flagString(parsed, "e") ?? "shodan"}`));
  }
  const out: string[] = [];
  const found: string[] = [];
  for (const query of queries) {
    const terms = [...query.matchAll(/([a-z.]+):(?:"([^"]*)"|(\S+))/gi)].map((m) => ({ field: m[1].toLowerCase(), value: m[2] ?? m[3] }));
    if (terms.length === 0) {
      stderr.push(info(`sim: write the query as field:"value", for example ssl:"Example Corp" or http.title:"Grafana".`));
      continue;
    }
    for (const host of world.hosts) {
      if (host.vendor || host.cloud || !rootFor(world, host.name) || resolve(world, host.name).nxdomain) continue;
      const port = indexedPort(host);
      const ip = resolve(world, host.name).addresses[0];
      if (!port || !ip || !terms.every((t) => matches(world, host, t.field, t.value))) continue;
      const values: Record<string, string> = { host: host.name, ip, port: String(port) };
      const line = format.replace(/host|ip|port/g, (k) => values[k]);
      if (!out.includes(line)) out.push(line);
      if (!found.includes(host.name)) found.push(host.name);
    }
  }
  if (found.length) ctx.events.push({ type: "discover", hosts: found, via: "search" });
  save(ctx, flagString(parsed, "o"), out, stderr);
  return { stdout: out, stderr, exitCode: 0 };
};

// ---- ffuf ----

interface FuzzResponse {
  status: number;
  size: number;
  words: number;
  lines: number;
  real: boolean;
}

function respond(host: WorldHost, path: string): FuzzResponse {
  const extra = host.paths?.[path];
  const body = extra ? extra.body : host.http!.catchAll || path === "/" ? pageBody(host) : "404 page not found";
  const status = extra ? extra.status : host.http!.catchAll || path === "/" ? host.http!.status : 404;
  return { status, size: body.length, words: body.split(/\s+/).filter(Boolean).length, lines: body.split("\n").length, real: !!extra };
}

/** "200-299,301" → a predicate. "all" matches everything. */
function codeSet(spec: string): (n: number) => boolean {
  if (spec === "all") return () => true;
  const parts = spec.split(",").map((p) => p.trim().split("-").map(Number));
  return (n) => parts.some(([a, b]) => (b ? n >= a && n <= b : n === a));
}

const numberSet = (spec?: string) => (spec ? spec.split(",").map(Number) : []);

export const ffuf: CommandHandler = (args, ctx) => {
  const parsed = parseGoFlags(args, {
    u: { value: true },
    w: { value: true },
    mc: { value: true },
    fc: { value: true },
    fs: { value: true },
    fw: { value: true },
    fl: { value: true },
    ac: {},
    s: {},
    o: { value: true },
    of: { value: true },
    t: { value: true },
    rate: { value: true },
    c: {},
    H: { value: true },
    p: { value: true },
    timeout: { value: true },
    recursion: {},
  });
  if ("error" in parsed) return fail(`Encountered error(s): ${parsed.error}`);
  const url = flagString(parsed, "u");
  const wordlist = flagString(parsed, "w")?.split(":")[0];
  if (!url || !wordlist) return fail(["Encountered error(s): 2 errors occured.", "\t* -u flag or -request flag is required", "\t* Either -w or --input-cmd flag is required", "", "Usage: ffuf -u https://target/FUZZ -w wordlist.txt"], 1);
  if (!url.includes("FUZZ")) return fail("Encountered error(s): 1 errors occured.\n\t* Keyword FUZZ defined, but not found in headers, method, URL or POST data.");
  const read = readFileLines(ctx.state, wordlist);
  if ("error" in read) return fail(`Encountered error(s): 1 errors occured.\n\t* open ${wordlist}: no such file or directory`);
  const words = read.lines.map((l) => l.trim()).filter((l) => l && !l.startsWith("#"));

  const m = /^(https?):\/\/([^/:]+)(?::(\d+))?(\/.*)?$/i.exec(url);
  if (!m) return fail(`Encountered error(s): 1 errors occured.\n\t* parse "${url}": invalid URL`);
  const world = ctx.world;
  const hostname = m[2].toLowerCase();
  const host = findHost(world, hostname);
  if (!isUnderRoot(world, hostname)) return fail([`sim: this simulated internet only contains ${scopeText(world)}.`], 1, "info");
  if (!host || resolve(world, hostname).nxdomain) return fail(`[ERR] Get "${url.replace("FUZZ", "")}": dial tcp: lookup ${hostname}: no such host`);
  const blocked = scopeCheck(ctx, host, "ffuf");
  if (blocked) return { stdout: [], stderr: [blocked], exitCode: 1 };
  if (!host.http) return fail(`[ERR] Get "${url.replace("FUZZ", "")}": dial tcp ${resolve(world, hostname).addresses[0]}:443: connect: connection refused`);

  const match = codeSet(flagString(parsed, "mc") ?? "200-299,301,302,307,401,403,405,500");
  const filterCodes = numberSet(flagString(parsed, "fc"));
  const filterSizes = numberSet(flagString(parsed, "fs"));
  const filterWords = numberSet(flagString(parsed, "fw"));
  const filterLines = numberSet(flagString(parsed, "fl"));
  // Auto-calibration: request a few random paths and filter whatever looks like their answer.
  const baseline = parsed.flags.has("ac") ? respond(host, "/ffufcalib-x7Qz2a") : null;
  const pathTemplate = m[4] ?? "/";
  const silent = parsed.flags.has("s");

  const out: string[] = [];
  const hits: string[] = [];
  const hitPaths: string[] = [];
  for (const word of words) {
    const path = pathTemplate.replace("FUZZ", word.replace(/^\//, ""));
    const r = respond(host, path);
    if (!match(r.status) || filterCodes.includes(r.status) || filterSizes.includes(r.size) || filterWords.includes(r.words) || filterLines.includes(r.lines)) continue;
    if (baseline && r.status === baseline.status && r.size === baseline.size && r.words === baseline.words) continue;
    hits.push(word);
    if (r.real) hitPaths.push(path);
    out.push(silent ? word : `${word.padEnd(24)} [Status: ${r.status}, Size: ${r.size}, Words: ${r.words}, Lines: ${r.lines}, Duration: ${stableBetween(`${host.name}${word}`, 18, 95)}ms]`);
  }
  ctx.events.push({ type: "probe", host: host.name });
  for (const path of hitPaths) ctx.events.push({ type: "fetch", host: host.name, path });

  const stderr: OutputLine[] = [];
  if (!silent) {
    stderr.push(
      err("        /'___\\  /'___\\           /'___\\       "),
      err("       /\\ \\__/ /\\ \\__/  __  __  /\\ \\__/       "),
      err("       \\ \\ ,__\\\\ \\ ,__\\/\\ \\/\\ \\ \\ \\ ,__\\      "),
      err("        \\ \\_\\/ \\ \\_\\/\\ \\ \\_\\ \\ \\ \\ \\_\\/      "),
      err("         \\/_/    \\/_/  \\/___/    \\/_/       "),
      err(""),
      err("       v2.1.0"),
      err("________________________________________________"),
      err(""),
      err(` :: Method           : GET`),
      err(` :: URL              : ${url}`),
      err(` :: Wordlist         : FUZZ: ${wordlist}`),
      err(` :: Matcher          : Response status: ${flagString(parsed, "mc") ?? "200-299,301,302,307,401,403,405,500"}`),
      ...(baseline ? [err(` :: Calibration      : auto (filtering responses like Size: ${baseline.size}, Words: ${baseline.words})`)] : []),
      err("________________________________________________"),
      err("")
    );
    if (!baseline && hits.length > words.length * 0.8 && words.length > 5) {
      stderr.push(info(`sim: ${hits.length} of ${words.length} words "matched" with the same size. That's a catch-all server, not ${hits.length} real pages: try -ac, or -fs with that size.`));
    }
  }
  const file = flagString(parsed, "o");
  if (file) save(ctx, file, hits.map((w) => url.replace("FUZZ", w)), stderr);
  return { stdout: out, stderr, exitCode: 0 };
};

// ---- cloudlist ----

export const cloudlist: CommandHandler = (args, ctx) => {
  const parsed = parseGoFlags(args, {
    pc: { value: true, aliases: ["provider-config"] },
    p: { value: true, aliases: ["provider"] },
    id: { value: true },
    host: {},
    ip: {},
    silent: {},
    o: { value: true, aliases: ["output"] },
    ep: { aliases: ["exclude-private"] },
    nc: { aliases: ["no-color"] },
  });
  if ("error" in parsed) return fail(`[FTL] Could not read flags: ${parsed.error}`);
  // Without -pc, cloudlist reads its default config, which this lab doesn't have.
  const config = flagString(parsed, "pc") ?? "~/.config/cloudlist/provider-config.yaml";
  if (ctx.state.files[config.replace(/^(\.\/|~\/)/, "")] === undefined) {
    return fail([`[FTL] Could not read provider config: open ${config}: no such file or directory`, "sim: cloudlist reads cloud credentials from a provider config. Try -pc provider-config.yaml."]);
  }
  const world = ctx.world;
  const wantedProviders = flagString(parsed, "p")?.split(",").map((p) => p.trim());
  const wantedIds = flagString(parsed, "id")?.split(",").map((p) => p.trim());
  const hostsOnly = parsed.flags.has("host");
  const ipsOnly = parsed.flags.has("ip");
  const silent = parsed.flags.has("silent");
  const stderr: OutputLine[] = [];
  if (!silent) stderr.push(err("[INF] Current cloudlist version v1.1.0 (latest)"));
  const out: string[] = [];
  const found: string[] = [];
  const accounts = (world.cloudAccounts ?? []).filter((a) => (!wantedProviders || wantedProviders.includes(a.provider)) && (!wantedIds || wantedIds.includes(a.id)));
  for (const account of accounts) {
    if (!silent) stderr.push(err(`[INF] Listing assets from provider: ${account.provider} services: route53,ec2,elb id: ${account.id}`));
    if (!ipsOnly) {
      out.push(...account.hosts);
      found.push(...account.hosts.filter((h) => findHost(world, h)));
    }
    if (!hostsOnly) out.push(...account.ips);
    if (!silent) stderr.push(err(`[INF] Found ${account.hosts.length} hosts and ${account.ips.length} IPs from provider ${account.provider} (id: ${account.id})`));
  }
  if (accounts.length === 0) stderr.push(info("sim: provider-config.yaml has no account matching those filters."));
  if (found.length) ctx.events.push({ type: "discover", hosts: found, via: "inventory" });
  save(ctx, flagString(parsed, "o"), out, stderr);
  return { stdout: [...new Set(out)], stderr, exitCode: 0 };
};

