import { writeFileLines } from "../shell/fs";
import { err, fail, info, type CommandHandler, type OutputLine } from "../shell/types";
import type { GameWorld, WorldHost } from "../types";
import { findHost, isUnderRoot, normaliseHostInput, passiveSubdomains, resolve, stableBetween, stableHash, scopeText, roots } from "../world";
import { flagString, parseGoFlags } from "./args";

/**
 * Passive discovery: subfinder, and certificate transparency through crt.sh
 * (curl), plus the slice of jq needed to read crt.sh's JSON. curl also
 * fetches pages from the world's web services.
 */

export const subfinder: CommandHandler = (args, ctx) => {
  const parsed = parseGoFlags(args, {
    d: { value: true, aliases: ["domain"] },
    silent: {},
    o: { value: true, aliases: ["output"] },
    all: {},
    nc: { aliases: ["no-color"] },
    v: {},
    h: { aliases: ["help"] },
  });
  if ("error" in parsed) return fail(`[FTL] Could not read flags: ${parsed.error}`);
  if (parsed.flags.has("h")) {
    return {
      stdout: [
        "Usage: subfinder -d <domain> [flags]",
        "  -d, -domain string   domain to find subdomains for",
        "  -silent              show only subdomains in output",
        "  -o, -output string   file to write output to",
        "  -all                 use all sources for enumeration",
      ],
      stderr: [],
      exitCode: 0,
    };
  }
  const domain = flagString(parsed, "d");
  if (!domain) {
    return fail("[FTL] Program exiting: no input list provided (use -d example.com)");
  }
  const target = normaliseHostInput(domain);
  const world = ctx.world;
  const stderr: OutputLine[] = [];
  const silent = parsed.flags.has("silent");
  if (!silent) stderr.push(err(`[INF] Enumerating subdomains for ${target}`));

  let results: string[] = [];
  if (roots(world).includes(target)) {
    results = passiveSubdomains(world, target);
    ctx.events.push({ type: "discover", hosts: results, via: "passive" });
  } else if (!isUnderRoot(world, target)) {
    stderr.push(info(`sim: this simulated internet only contains ${scopeText(world)}.`));
  }

  if (!silent) {
    const ms = stableBetween(target, 100, 999);
    stderr.push(err(`[INF] Found ${results.length} subdomains for ${target} in 2 seconds ${ms} milliseconds`));
  }
  const out = flagString(parsed, "o");
  if (out) {
    const problem = writeFileLines(ctx.state, out, results, false);
    if (problem) stderr.push(err(`[ERR] Could not create file ${problem}`));
  }
  return { stdout: results, stderr, exitCode: 0 };
};

// ---- crt.sh ----

interface CrtEntry {
  issuer_ca_id: number;
  issuer_name: string;
  common_name: string;
  name_value: string;
  id: number;
  entry_timestamp: string;
  not_before: string;
  not_after: string;
  serial_number: string;
}

function likeToRegex(pattern: string): RegExp {
  const escaped = pattern
    .toLowerCase()
    .split("")
    .map((c) => (c === "%" ? ".*" : c === "_" ? "." : c.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")))
    .join("");
  return new RegExp(`^${escaped}$`);
}

export function crtshEntries(world: GameWorld, query: string): CrtEntry[] {
  const re = likeToRegex(query);
  const entries: CrtEntry[] = [];
  for (const host of world.hosts) {
    for (const cert of host.certificates ?? []) {
      if (cert.selfSigned) continue;
      const names = cert.names ?? [host.name];
      if (!names.some((n) => re.test(n))) continue;
      const start = new Date(`${cert.issued}T00:00:00Z`);
      const seed = `${host.name}${cert.issued}`;
      start.setUTCHours(stableBetween(seed, 0, 23), stableBetween(`${seed}m`, 0, 59), stableBetween(`${seed}s`, 0, 59));
      const end = new Date(start.getTime() + (cert.days ?? 90) * 86400000 - 1000);
      const iso = (d: Date) => d.toISOString().slice(0, 19);
      const base = 14_000_000_000 + (stableHash(seed) % 900_000_000);
      const serial = stableHash(`${seed}serial`).toString(16).padStart(8, "0") + stableHash(seed).toString(16).padStart(8, "0");
      // crt.sh lists the precertificate and the final certificate separately.
      for (const [offset, ms] of [[0, "312"], [1, "908"]] as const) {
        entries.push({
          issuer_ca_id: 295810 + (stableHash(cert.issuer) % 1000),
          issuer_name: cert.issuer,
          common_name: names[0],
          name_value: names.join("\n"),
          id: base + offset,
          entry_timestamp: `${iso(new Date(start.getTime() + 60000 + offset * 4000))}.${ms}`,
          not_before: iso(start),
          not_after: iso(end),
          serial_number: serial,
        });
      }
    }
  }
  return entries.sort((a, b) => b.entry_timestamp.localeCompare(a.entry_timestamp));
}

export function pageBody(host: WorldHost): string {
  const http = host.http!;
  return http.body ?? `<!doctype html>\n<html><head><title>${http.title}</title></head>\n<body><h1>${http.title}</h1></body></html>`;
}

const STATUS_TEXT: Record<number, string> = {
  200: "OK", 301: "Moved Permanently", 302: "Found", 401: "Unauthorized",
  403: "Forbidden", 404: "Not Found", 500: "Internal Server Error",
};

export const curl: CommandHandler = (args, ctx) => {
  let silent = false;
  let headOnly = false;
  let includeHeaders = false;
  let output: string | undefined;
  let url: string | undefined;
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === "-o" || a === "--output") output = args[++i];
    else if (a === "-H" || a === "-A" || a === "--header" || a === "--user-agent" || a === "-m" || a === "--max-time") i++;
    else if (/^-[sSIiLkfv]+$/.test(a)) {
      if (a.includes("s")) silent = true;
      if (a.includes("I")) headOnly = true;
      if (a.includes("i")) includeHeaders = true;
    } else if (a === "--silent") silent = true;
    else if (a.startsWith("-")) return fail(`curl: option ${a}: is unknown`, 2);
    else url = a;
  }
  if (!url) return fail(["curl: no URL specified!", "curl: try 'curl --help' for more information"], 2);

  const world = ctx.world;
  const stderr: OutputLine[] = [];
  const m = /^(?:(https?):\/\/)?([^/?#:]+)(?::(\d+))?([^?#]*)(\?[^#]*)?/i.exec(url);
  if (!m) return fail(`curl: (3) URL rejected: Malformed input to a URL function`, 3);
  const scheme = (m[1] ?? "http").toLowerCase();
  const hostname = m[2].toLowerCase();
  const port = m[3] ? Number(m[3]) : scheme === "https" ? 443 : 80;
  const path = m[4] || "/";
  const query = new URLSearchParams((m[5] ?? "").replace(/^\?/, "").replace(/%(?![0-9a-f]{2})/gi, "%25"));

  let body: string[];
  let status = 200;
  let headers: string[] = [];

  if (hostname === "crt.sh") {
    const q = query.get("q") ?? query.get("Identity") ?? "";
    const entries = q ? crtshEntries(world, q) : [];
    if (entries.length) ctx.events.push({ type: "discover", hosts: [...new Set(entries.flatMap((e) => e.name_value.split("\n")).filter((n) => findHost(world, n)))], via: "ct" });
    if (query.get("output") === "json") {
      body = [JSON.stringify(entries)];
      headers = ["content-type: application/json"];
    } else {
      body = [
        "<!DOCTYPE html><html><head><title>crt.sh | " + q + "</title></head><body>",
        "<table>",
        ...entries.map((e) => `<tr><td>${e.id}</td><td>${e.entry_timestamp.slice(0, 10)}</td><td>${e.not_before.slice(0, 10)}</td><td>${e.not_after.slice(0, 10)}</td><td>${e.common_name}</td><td>${e.name_value.replace(/\n/g, "<br>")}</td><td>${e.issuer_name}</td></tr>`),
        "</table></body></html>",
      ];
      stderr.push(info("sim: add &output=json to the URL to get JSON you can pipe into jq."));
      headers = ["content-type: text/html; charset=UTF-8"];
    }
  } else if (!findHost(world, hostname) && resolve(world, hostname).wildcard && world.apex.wildcard?.http) {
    // Wildcard DNS: the name "exists", and the catch-all server answers.
    const page = world.apex.wildcard.http;
    status = page.status;
    body = (page.body ?? `<!doctype html>\n<html><head><title>${page.title}</title></head>\n<body><h1>${page.title}</h1></body></html>`).split("\n");
    if (page.server) headers.push(`server: ${page.server}`);
    headers.push("content-type: text/html; charset=utf-8");
  } else {
    const host = findHost(world, hostname);
    if (!host || host.dns.nxdomain || !isUnderRoot(world, hostname)) {
      if (!isUnderRoot(world, hostname)) stderr.push(info(`sim: this simulated internet only contains ${scopeText(world)} and crt.sh.`));
      return { stdout: [], stderr: [...stderr, err(`curl: (6) Could not resolve host: ${hostname}`)], exitCode: 6 };
    }
    if (!host.http) {
      return fail(`curl: (7) Failed to connect to ${hostname} port ${scheme === "https" ? 443 : 80} after ${stableBetween(hostname, 20, 90)} ms: Couldn't connect to server`, 7);
    }
    const servicePort = host.http.port;
    if (servicePort ? port !== servicePort : port !== 80 && port !== 443) {
      return fail(`curl: (7) Failed to connect to ${hostname} port ${port} after ${stableBetween(hostname, 20, 90)} ms: Couldn't connect to server`, 7);
    }
    if (scheme === "https" && host.http.scheme === "http") {
      return fail(`curl: (7) Failed to connect to ${hostname} port ${port} after ${stableBetween(hostname, 20, 90)} ms: Couldn't connect to server`, 7);
    }
    ctx.events.push({ type: "probe", host: host.name });
    const extra = host.paths?.[path];
    if (path !== "/") ctx.events.push({ type: "fetch", host: host.name, path });
    if (scheme === "http" && host.http.scheme === "https" && !servicePort) {
      status = 301;
      headers = [`location: https://${host.name}${path}`];
      body = ["<html><head><title>301 Moved Permanently</title></head><body>301 Moved Permanently</body></html>"];
    } else if (extra) {
      status = extra.status;
      // A trailing newline ends the last line; it doesn't start an empty one.
      body = extra.body.replace(/\n$/, "").split("\n");
      headers.push(`content-type: ${extra.contentType ?? "text/plain"}`);
      if (extra.location) headers.push(`location: ${extra.location}`);
    } else if (path !== "/" && !host.http.catchAll) {
      status = 404;
      body = ["<html><head><title>404 Not Found</title></head><body><h1>Not Found</h1></body></html>"];
    } else {
      status = host.http.status;
      body = pageBody(host).split("\n");
    }
    if (host.http.server) headers.unshift(`server: ${host.http.server}`);
    if (!extra) headers.push("content-type: text/html; charset=utf-8");
  }

  const statusLine = `HTTP/1.1 ${status} ${STATUS_TEXT[status] ?? ""}`.trim();
  let stdout = body;
  if (headOnly) stdout = [statusLine, ...headers, ""];
  else if (includeHeaders) stdout = [statusLine, ...headers, "", ...body];

  if (!silent && !ctx.stdoutIsTerminal && !output) {
    const size = stdout.join("\n").length;
    stderr.push(
      err("  % Total    % Received % Xferd  Average Speed   Time    Time     Time  Current"),
      err("                                 Dload  Upload   Total   Spent    Left  Speed"),
      err(`100 ${String(size).padStart(5)}  100 ${String(size).padStart(5)}    0     0  ${String(size * 4).padStart(5)}      0 --:--:-- --:--:-- --:--:-- ${String(size * 4).padStart(5)}`)
    );
  }
  if (output) {
    const problem = writeFileLines(ctx.state, output, stdout, false);
    if (problem) return fail(`curl: (23) Failure writing output to destination: ${problem}`, 23);
    return { stdout: [], stderr, exitCode: 0 };
  }
  return { stdout, stderr, exitCode: 0 };
};

// ---- jq (a small subset) ----

type Json = unknown;

function splitPipes(filter: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let inString = false;
  let current = "";
  for (let i = 0; i < filter.length; i++) {
    const c = filter[i];
    if (inString) {
      current += c;
      if (c === "\\") { current += filter[++i] ?? ""; continue; }
      if (c === '"') inString = false;
      continue;
    }
    if (c === '"') inString = true;
    if (c === "(" || c === "[") depth++;
    if (c === ")" || c === "]") depth--;
    if (c === "|" && depth === 0) { parts.push(current.trim()); current = ""; continue; }
    current += c;
  }
  parts.push(current.trim());
  return parts;
}

function getPath(value: Json, path: string): Json[] {
  // ".a.b", ".[]", ".[0]", ".a[]"
  let results: Json[] = [value];
  const re = /\.([A-Za-z_][A-Za-z0-9_]*)|\[(\d*)\]|\.(?=\[)/g;
  const consumed = path.replace(re, "");
  if (consumed !== "" && consumed !== ".") throw new Error(`syntax error, unexpected INVALID_CHARACTER, expecting end of file (Unix shell quoting issues?) at <top-level>, line 1:\n${path}`);
  for (const m of path.matchAll(re)) {
    if (m[1] !== undefined) {
      results = results.map((v) => {
        if (v === null) return null;
        if (typeof v !== "object" || Array.isArray(v)) throw new Error(`Cannot index ${Array.isArray(v) ? "array" : typeof v} with "${m[1]}"`);
        return (v as Record<string, Json>)[m[1]] ?? null;
      });
    } else if (m[2] !== undefined) {
      if (m[2] === "") {
        results = results.flatMap((v) => {
          if (Array.isArray(v)) return v;
          if (v && typeof v === "object") return Object.values(v);
          throw new Error(`Cannot iterate over ${v === null ? "null" : typeof v}`);
        });
      } else {
        const idx = Number(m[2]);
        results = results.map((v) => (Array.isArray(v) ? v[idx] ?? null : null));
      }
    }
  }
  return results;
}

function evalTerm(value: Json, term: string): Json[] {
  if (term === "." || term === "") return [value];
  if (term === "length") {
    if (Array.isArray(value) || typeof value === "string") return [value.length];
    if (value && typeof value === "object") return [Object.keys(value).length];
    return [0];
  }
  if (term === "keys") return [Object.keys((value as object) ?? {}).sort()];
  if (term === "keys[]") return Object.keys((value as object) ?? {}).sort();
  if (term === "unique" || term === "sort") {
    const arr = [...(value as Json[])].map((v) => JSON.stringify(v)).sort();
    return [(term === "unique" ? [...new Set(arr)] : arr).map((s) => JSON.parse(s))];
  }
  const map = /^map\((.*)\)$/.exec(term);
  if (map) return [(value as Json[]).flatMap((v) => evalFilter(v, map[1]))];
  const select = /^select\((.*)\)$/.exec(term);
  if (select) {
    const cond = select[1];
    const cmp = /^(.*?)\s*(==|!=)\s*"(.*)"$/.exec(cond);
    if (cmp) {
      const [left] = evalFilter(value, cmp[1]);
      return (left === cmp[3]) === (cmp[2] === "==") ? [value] : [];
    }
    const fn = /^(.*?)\s*\|\s*(contains|startswith|endswith|test)\("(.*)"\)$/.exec(cond);
    if (fn) {
      const [left] = evalFilter(value, fn[1]);
      const s = String(left ?? "");
      const hit = fn[2] === "contains" ? s.includes(fn[3]) : fn[2] === "startswith" ? s.startsWith(fn[3]) : fn[2] === "endswith" ? s.endsWith(fn[3]) : new RegExp(fn[3]).test(s);
      return hit ? [value] : [];
    }
    throw new Error("select: this terminal's jq supports select(.field == \"x\") and select(.field | contains(\"x\"))");
  }
  if (term.startsWith('"') && term.endsWith('"')) {
    const inner = term.slice(1, -1);
    return [inner.replace(/\\\((.*?)\)/g, (_, f: string) => {
      const [v] = evalFilter(value, f);
      return typeof v === "string" ? v : JSON.stringify(v);
    }).replace(/\\n/g, "\n").replace(/\\t/g, "\t")];
  }
  if (term.startsWith(".")) return getPath(value, term);
  throw new Error(`${term}/0 is not defined at <top-level>, line 1:`);
}

function evalFilter(value: Json, filter: string): Json[] {
  let results: Json[] = [value];
  for (const term of splitPipes(filter)) results = results.flatMap((v) => evalTerm(v, term));
  return results;
}

export const jq: CommandHandler = (args, ctx) => {
  let raw = false;
  let compact = false;
  const rest: string[] = [];
  for (const a of args) {
    if (/^-[rcM]+$/.test(a)) { if (a.includes("r")) raw = true; if (a.includes("c")) compact = true; }
    else if (a === "--raw-output") raw = true;
    else if (a.startsWith("-")) return fail(`jq: Unknown option: ${a}`, 2);
    else rest.push(a);
  }
  const filter = rest[0] ?? ".";
  let text: string;
  if (rest[1]) {
    const file = ctx.state.files[rest[1].replace(/^\.\//, "")];
    if (file === undefined) return fail(`jq: error: Could not open ${rest[1]}: No such file or directory`, 2);
    text = file;
  } else if (ctx.stdin) text = ctx.stdin.join("\n");
  else return fail("jq is waiting for JSON, but nothing was piped in. Try: curl -s \"https://crt.sh/?q=%.example&output=json\" | jq .", 2, "info");

  let data: Json;
  try { data = JSON.parse(text); }
  catch { return fail("jq: parse error: Invalid numeric literal at line 1, column 10", 2); }
  try {
    const results = evalFilter(data, filter);
    const out = results.flatMap((r) => (raw && typeof r === "string" ? r.split("\n") : (compact ? JSON.stringify(r) : JSON.stringify(r, null, 2)).split("\n")));
    return { stdout: out, stderr: [], exitCode: 0 };
  } catch (e) {
    return fail(`jq: error (at <stdin>:0): ${(e as Error).message}`, 5);
  }
};
