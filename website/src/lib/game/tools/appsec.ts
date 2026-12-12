import { writeFileLines } from "../shell/fs";
import { err, fail, info, type CommandHandler, type OutputLine } from "../shell/types";
import type { WorldSecret } from "../types";
import { findHost, inCidr, isUnderRoot, normaliseHostInput, resolve, stableBetween } from "../world";
import { flagString, parseGoFlags, readTargets } from "./args";

/**
 * World 3's tools: alterx (subdomain permutations), katana (crawling),
 * trufflehog (secrets in git history) and cdncheck (which addresses belong
 * to a CDN, cloud or WAF).
 */

function save(ctx: Parameters<CommandHandler>[1], file: string | undefined, lines: string[], stderr: OutputLine[]) {
  if (!file) return;
  const problem = writeFileLines(ctx.state, file, lines, false);
  if (problem) stderr.push(err(`[ERR] ${problem}`));
}

// ---- alterx ----

/** Words alterx combines with each known subdomain. A small slice of its default payloads. */
const ALTERX_WORDS = ["dev", "staging", "stage", "prod", "test", "internal", "ml", "api", "v2", "old", "beta", "admin"];

export const alterx: CommandHandler = (args, ctx) => {
  const parsed = parseGoFlags(args, {
    l: { value: true, aliases: ["list"] },
    p: { value: true, aliases: ["pattern"] },
    pp: { value: true, aliases: ["payload"] },
    silent: {},
    o: { value: true, aliases: ["output"] },
    limit: { value: true },
    en: { aliases: ["enrich"] },
    nc: { aliases: ["no-color"] },
  });
  if ("error" in parsed) return fail(`[FTL] Could not read flags: ${parsed.error}`);
  if (parsed.flags.has("p") || parsed.flags.has("pp")) {
    return fail("sim: custom patterns and payloads aren't simulated. The default patterns are: {{word}}-{{sub}}, {{sub}}-{{word}}, {{word}}.{{sub}} and {{sub}}{{number}}.", 1, "info");
  }
  // -l takes a file or a comma-separated list, like the real tool.
  const listArg = flagString(parsed, "l");
  const fromFile = listArg && ctx.state.files[listArg] !== undefined;
  const input = readTargets(ctx, fromFile ? { file: listArg } : { targets: listArg });
  if ("error" in input) return fail(`[FTL] Could not read input: ${input.error}`);
  if (input.targets.length === 0) return fail("alterx needs known subdomains: -l subs.txt, or pipe them in (subfinder ... | alterx)", 1, "info");

  const world = ctx.world;
  const known = new Set(input.targets.map(normaliseHostInput));
  const out: string[] = [];
  const seen = new Set<string>();
  const add = (name: string) => {
    if (known.has(name) || seen.has(name)) return;
    seen.add(name);
    out.push(name);
  };
  for (const name of known) {
    if (!isUnderRoot(world, name) || name === world.rootDomain) continue;
    const sub = name.slice(0, -(world.rootDomain.length + 1));
    for (const w of ALTERX_WORDS) {
      add(`${w}-${sub}.${world.rootDomain}`);
      add(`${sub}-${w}.${world.rootDomain}`);
      add(`${w}.${sub}.${world.rootDomain}`);
    }
    for (const n of [1, 2, 3]) add(`${sub}${n}.${world.rootDomain}`);
  }
  const limit = Number(flagString(parsed, "limit")) || 0;
  const results = limit > 0 ? out.slice(0, limit) : out;
  const stderr: OutputLine[] = [];
  if (!parsed.flags.has("silent")) {
    stderr.push(err(`[INF] Generated ${results.length} permutations in ${stableBetween(ctx.commandLine, 1, 9)}.${stableBetween(ctx.commandLine + "ms", 100, 999)}ms`));
  }
  save(ctx, flagString(parsed, "o"), results, stderr);
  return { stdout: results, stderr, exitCode: 0 };
};

// ---- katana ----

const urlHost = (url: string) => normaliseHostInput(url);

export const katana: CommandHandler = (args, ctx) => {
  const parsed = parseGoFlags(args, {
    u: { value: true, aliases: ["list"] },
    d: { value: true, aliases: ["depth"] },
    jc: { aliases: ["js-crawl"] },
    silent: {},
    o: { value: true, aliases: ["output"] },
    nc: { aliases: ["no-color"] },
    kf: { value: true, aliases: ["known-files"] },
    headless: { aliases: ["hl"] },
    c: { value: true, aliases: ["concurrency"] },
    rl: { value: true, aliases: ["rate-limit"] },
  });
  if ("error" in parsed) return fail(`[FTL] Could not read flags: ${parsed.error}`);
  const input = readTargets(ctx, { targets: flagString(parsed, "u") });
  if ("error" in input) return fail(`[FTL] Could not read input: ${input.error}`);
  if (input.targets.length === 0) return fail("katana needs a start URL: -u https://app.example.example, or pipe URLs in", 1, "info");

  const world = ctx.world;
  const depth = Number(flagString(parsed, "d") ?? 3) || 3;
  const js = parsed.flags.has("jc");
  const stderr: OutputLine[] = [];
  const out: string[] = [];
  const seen = new Set<string>();
  const emit = (raw: string) => {
    // https://host/ and https://host are the same page.
    const url = raw.replace(/^([a-z]+:\/\/[^/]+)\/$/i, "$1");
    if (seen.has(url)) return;
    seen.add(url);
    out.push(url);
  };
  const found = new Set<string>();
  const crawled = new Set<string>();
  // Breadth-first over pages, staying inside the root domain (katana's default field scope).
  let frontier: { url: string; level: number }[] = [];
  for (const raw of input.targets) {
    const name = urlHost(raw);
    if (!isUnderRoot(world, name)) {
      stderr.push(info(`sim: this simulated internet only contains ${world.rootDomain}.`));
      continue;
    }
    const host = findHost(world, name);
    if (!host?.http || resolve(world, name).nxdomain) {
      stderr.push(err(`[ERR] Could not crawl ${raw}: no web service answered`));
      continue;
    }
    frontier.push({ url: /^[a-z]+:\/\//i.test(raw) ? raw : `${host.http.scheme}://${name}`, level: 1 });
  }
  while (frontier.length) {
    const next: typeof frontier = [];
    for (const { url, level } of frontier) {
      const name = urlHost(url);
      const host = findHost(world, name);
      if (!host?.http || crawled.has(name)) continue;
      const blocked = host.vendor;
      crawled.add(name);
      emit(url);
      if (blocked) continue;
      ctx.events.push({ type: "probe", host: host.name });
      const links = [...(host.links ?? []), ...(js ? host.jsLinks ?? [] : [])];
      for (const link of links) {
        const target = urlHost(link);
        if (!isUnderRoot(world, target)) continue; // Out of scope: neither listed nor followed.
        emit(link);
        if (findHost(world, target) && target !== name) found.add(target);
        if (level < depth && target !== name && !/\.(js|css|png|svg|ico|woff2?)$/.test(link)) next.push({ url: link, level: level + 1 });
      }
    }
    frontier = next;
  }
  if (found.size) ctx.events.push({ type: "discover", hosts: [...found], via: "crawl" });
  if (!parsed.flags.has("silent")) {
    stderr.unshift(err("[INF] Current katana version v1.1.2"), err(`[INF] Started standard crawling for => ${input.targets[0]}`));
    if (!js && out.some((u) => u.endsWith(".js"))) stderr.push(info("sim: katana found JavaScript files. -jc parses them for endpoints too."));
  }
  save(ctx, flagString(parsed, "o"), out, stderr);
  return { stdout: out, stderr, exitCode: 0 };
};

// ---- trufflehog ----

function secretBlock(s: WorldSecret, repo: string): string[] {
  return [
    s.verified ? "✅ Found verified result 🐷🔑" : "Found unverified result 🐷🔑❓",
    `Detector Type: ${s.detector}`,
    "Decoder Type: PLAIN",
    `Raw result: ${s.raw}`,
    `Commit: ${s.commit}`,
    `Email: ${s.email}`,
    `File: ${s.file}`,
    `Line: ${s.line}`,
    `Repository: ${repo}`,
    `Timestamp: ${s.timestamp}`,
    "",
  ];
}

export const trufflehog: CommandHandler = (args, ctx) => {
  const [mode, ...rest] = args;
  if (!mode || mode === "--help" || mode === "-h") {
    return fail(["usage: trufflehog [<flags>] <command> [<args> ...]", "", "Commands:", "  git <uri>     Find credentials in git repositories.", "  github        Find credentials in GitHub repositories.", "  filesystem    Find credentials in a filesystem."], mode ? 0 : 1);
  }
  if (mode !== "git") {
    return fail(`sim: only "trufflehog git <repo-url>" is simulated. Try: trufflehog git ${ctx.world.repos?.[0]?.url ?? "https://git.example.example/org/repo.git"}`, 1, "info");
  }
  let url: string | undefined;
  let results = ["verified", "unverified", "unknown"];
  let json = false;
  for (let i = 0; i < rest.length; i++) {
    const a = rest[i];
    if (a === "--json" || a === "-j") json = true;
    else if (a === "--only-verified") results = ["verified"];
    else if (a.startsWith("--results=")) results = a.slice(10).split(",");
    else if (a === "--results") results = (rest[++i] ?? "").split(",");
    else if (a === "--no-update" || a === "--no-verification" || a === "--fail") continue;
    else if (a.startsWith("--branch") || a.startsWith("--since-commit") || a.startsWith("--max-depth")) {
      if (!a.includes("=")) i++;
    } else if (a.startsWith("-")) return fail(`trufflehog: error: unknown long flag '${a}'`);
    else url = a;
  }
  if (!url) return fail("trufflehog: error: required argument 'uri' not provided");
  const world = ctx.world;
  const repo = world.repos?.find((r) => r.url === url || r.url === `${url}.git` || r.url.replace(/\.git$/, "") === url);
  if (!repo) {
    if (!isUnderRoot(world, normaliseHostInput(url))) return fail(`sim: this simulated internet only contains ${world.rootDomain}.`, 1, "info");
    return fail(`error cloning repo {"repo": "${url}", "error": "repository not found"}`);
  }
  const shown = repo.secrets.filter((s) => results.includes(s.verified ? "verified" : "unverified"));
  const out: string[] = json ? [] : ["🐷🔑🐷  TruffleHog. Unearth your secrets. 🐷🔑🐷", ""];
  const leaked: string[] = [];
  for (const s of shown) {
    ctx.events.push({ type: "secret", host: repo.host, detector: s.detector, verified: s.verified });
    if (s.reveals) leaked.push(s.reveals);
    if (json) {
      out.push(JSON.stringify({
        SourceMetadata: { Data: { Git: { commit: s.commit, file: s.file, email: s.email, repository: repo.url, timestamp: s.timestamp, line: s.line } } },
        SourceName: "trufflehog - git",
        DetectorName: s.detector,
        DecoderName: "PLAIN",
        Verified: s.verified,
        Raw: s.raw,
      }));
    } else out.push(...secretBlock(s, repo.url));
  }
  if (leaked.length) ctx.events.push({ type: "discover", hosts: leaked, via: "leak" });
  const verified = shown.filter((s) => s.verified).length;
  const stderr: OutputLine[] = [
    err(`${ctx.now.toISOString()}\tinfo-0\ttrufflehog\tfinished scanning\t{"chunks": ${stableBetween(repo.url, 200, 900)}, "verified_secrets": ${verified}, "unverified_secrets": ${shown.length - verified}, "scan_duration": "${stableBetween(ctx.commandLine, 1, 4)}.${stableBetween(repo.url, 10, 99)}s", "trufflehog_version": "3.88.0"}`),
  ];
  return { stdout: out, stderr, exitCode: 0 };
};

// ---- cdncheck ----

export const cdncheck: CommandHandler = (args, ctx) => {
  const parsed = parseGoFlags(args, {
    i: { value: true, aliases: ["input"] },
    resp: {},
    silent: {},
    o: { value: true, aliases: ["output"] },
    nc: { aliases: ["no-color"] },
    mcdn: { aliases: ["match-cdn"] },
    mcloud: { aliases: ["match-cloud"] },
    mwaf: { aliases: ["match-waf"] },
    fcdn: { aliases: ["filter-cdn"] },
    fcloud: { aliases: ["filter-cloud"] },
    fwaf: { aliases: ["filter-waf"] },
  });
  if ("error" in parsed) return fail(`[FTL] Could not read flags: ${parsed.error}`);
  const inputArg = flagString(parsed, "i");
  const fromFile = inputArg && ctx.state.files[inputArg] !== undefined;
  const input = readTargets(ctx, fromFile ? { file: inputArg } : { targets: inputArg });
  if ("error" in input) return fail(`[FTL] Could not read input: ${input.error}`);
  if (input.targets.length === 0) return fail("cdncheck needs IPs or hostnames: -i 198.51.100.7, -i hosts.txt, or pipe them in", 1, "info");

  const world = ctx.world;
  const match = (["cdn", "cloud", "waf"] as const).filter((t) => parsed.flags.has(`m${t}`));
  const filter = (["cdn", "cloud", "waf"] as const).filter((t) => parsed.flags.has(`f${t}`));
  const out: string[] = [];
  for (const raw of input.targets) {
    const value = raw.split(/\s+/)[0];
    const isIp = /^\d+\.\d+\.\d+\.\d+$/.test(value);
    const name = isIp ? value : normaliseHostInput(value);
    const ips = isIp ? [value] : resolve(world, name).addresses;
    const provider = (world.providers ?? []).find((p) => ips.some((ip) => inCidr(ip, p.cidr)));
    if (!provider) continue;
    if (match.length && !match.includes(provider.type)) continue;
    if (filter.includes(provider.type)) continue;
    out.push(parsed.flags.has("resp") ? `${name} [${provider.type}] [${provider.name}]` : name);
  }
  const stderr: OutputLine[] = [];
  if (!parsed.flags.has("silent")) stderr.push(err("[INF] Current cdncheck version v1.1.0 (latest)"));
  save(ctx, flagString(parsed, "o"), out, stderr);
  return { stdout: out, stderr, exitCode: 0 };
};
