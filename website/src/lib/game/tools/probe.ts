import { writeFileLines } from "../shell/fs";
import { err, fail, guard, info, type CommandHandler, type OutputLine, type ShellContext } from "../shell/types";
import type { WorldHost } from "../types";
import { findHost, findHostByIp, formatNmapStart, isUnderRoot, registeredTo, rootFor, normaliseHostInput, resolve, stableBetween, scopeText } from "../world";
import { flagString, parseGoFlags, readTargets } from "./args";

/** Active probing: httpx for web services, nmap for ports. */

export const httpx: CommandHandler = (args, ctx) => {
  const parsed = parseGoFlags(args, {
    l: { value: true, aliases: ["list"] },
    u: { value: true, aliases: ["target"] },
    silent: {},
    sc: { aliases: ["status-code"] },
    title: {},
    td: { aliases: ["tech-detect"] },
    server: { aliases: ["web-server"] },
    ip: {},
    cname: {},
    mc: { value: true, aliases: ["match-code"] },
    fc: { value: true, aliases: ["filter-code"] },
    o: { value: true, aliases: ["output"] },
    nc: { aliases: ["no-color"] },
    fr: { aliases: ["follow-redirects"] },
    "rate-limit": { value: true, aliases: ["rl"] },
    ports: { value: true, aliases: ["p"] },
    favicon: {},
  });
  if ("error" in parsed) return fail(`[FTL] Could not read flags: ${parsed.error}`);
  const input = readTargets(ctx, { file: flagString(parsed, "l"), targets: flagString(parsed, "u") });
  if ("error" in input) return fail(`[FTL] Could not read input file: ${input.error}`);
  // An empty pipe (nothing new today) is normal in a pipeline: exit quietly, as httpx does.
  if (input.targets.length === 0 && ctx.stdin !== null && !flagString(parsed, "l") && !flagString(parsed, "u")) return { stdout: [], stderr: [], exitCode: 0 };
  if (input.targets.length === 0) {
    return fail("httpx needs targets: -l subs.txt, -u host, or pipe them in (subfinder ... | httpx)", 1, "info");
  }
  const codes = (v?: string) => (v ? v.split(",").map(Number) : null);
  const match = codes(flagString(parsed, "mc"));
  const filter = codes(flagString(parsed, "fc"));
  const portFlag = flagString(parsed, "ports");
  const ports = portFlag ? portFlag.split(",").map((p) => Number(p.replace(/^https?:/, ""))).filter(Boolean) : [80, 443];
  const world = ctx.world;
  const out: string[] = [];
  const stderr: OutputLine[] = [];
  for (const raw of input.targets) {
    const name = normaliseHostInput(raw);
    // A port in the target itself (host:11434, http://host:11434/) wins over -ports.
    const inline = /^(?:[a-z]+:\/\/)?[^/:]+:(\d+)/i.exec(raw.trim());
    const wanted = inline ? [Number(inline[1])] : ports;
    if (!isUnderRoot(world, name)) continue;
    const host = findHost(world, name);
    const wild = !host && resolve(world, name).wildcard ? world.apex.wildcard?.http : undefined;
    if (!wild && (!host || !host.http || resolve(world, name).nxdomain)) continue;
    const h = wild ?? host!.http!;
    // Services on a non-standard port only answer when that port is probed.
    if (h.port ? !wanted.includes(h.port) : !wanted.some((p) => p === 80 || p === 443)) continue;
    if (host) ctx.events.push({ type: "probe", host: host.name });
    if (match && !match.includes(h.status)) continue;
    if (filter && filter.includes(h.status)) continue;
    const parts = [`${h.scheme}://${name}${h.port ? `:${h.port}` : ""}`];
    if (parsed.flags.has("sc")) parts.push(`[${h.status}]`);
    if (parsed.flags.has("title")) parts.push(`[${h.title}]`);
    if (parsed.flags.has("server") && h.server) parts.push(`[${h.server}]`);
    const res = resolve(world, name);
    if (parsed.flags.has("ip") && res.addresses[0]) parts.push(`[${res.addresses[0]}]`);
    if (parsed.flags.has("cname") && res.cname) parts.push(`[${res.cname}]`);
    if (parsed.flags.has("td") && h.tech?.length) parts.push(`[${h.tech.join(",")}]`);
    if (parsed.flags.has("favicon") && h.favicon !== undefined) parts.push(`[${h.favicon}]`);
    out.push(parts.join(" "));
  }
  const file = flagString(parsed, "o");
  if (file) {
    const problem = writeFileLines(ctx.state, file, out, false);
    if (problem) stderr.push(err(`[ERR] ${problem}`));
  }
  return { stdout: out, stderr, exitCode: 0 };
};

/** Ports nmap scans with -F / --top-ports 100. */
export const TOP_100 = new Set([21, 22, 23, 25, 53, 80, 110, 111, 135, 139, 143, 443, 445, 993, 995, 1433, 1723, 3306, 3389, 5432, 5900, 6379, 8000, 8080, 8443, 8888, 9200]);

/** Refuse active scans of hosts the organisation doesn't run. */
export function scopeCheck(ctx: ShellContext, host: WorldHost, tool: string): OutputLine | null {
  const owner = registeredTo(ctx.world, host.name);
  if (!host.vendor && !owner) return null;
  ctx.state.scopeBlocks.push(host.name);
  ctx.events.push({ type: "scope-block", host: host.name });
  if (!host.vendor && owner) {
    return guard(
      `scope-guard: ${rootFor(ctx.world, host.name)} is registered to ${owner}, not ${ctx.world.name}. ${tool} would probe a server someone else runs, which scope.txt doesn't authorise. Skipped.`
    );
  }
  return guard(
    `scope-guard: ${host.name} is run by ${host.vendor}${host.dns.cname ? ` (CNAME ${host.dns.cname})` : ""}. ${tool} would probe ${host.vendor}'s servers, which scope.txt doesn't authorise. Skipped.`
  );
}

export const nmap: CommandHandler = (args, ctx) => {
  let versions = false;
  let ports: number[] | null = null;
  let top = 1000;
  let listFile: string | undefined;
  let outFile: string | undefined;
  const targets: string[] = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === "-sV") versions = true;
    else if (a === "-sS" || a === "-O" || a === "-A" || a === "-sU") {
      return fail(
        a === "-O" || a === "-A"
          ? "TCP/IP fingerprinting (for OS scan) requires root privileges.\nQUITTING!".split("\n")
          : ["You requested a scan type which requires root privileges.", "QUITTING!"]
      );
    } else if (a === "-sT" || a === "-Pn" || a === "-n" || a === "--open" || /^-T[0-5]$/.test(a) || /^-v+$/.test(a)) continue;
    else if (a === "-F") top = 100;
    else if (a === "--top-ports") top = Number(args[++i]) || 1000;
    else if (a === "--max-rate" || a === "--scan-delay" || a === "--min-rate") i++;
    else if (a.startsWith("-p")) {
      const spec = a === "-p" ? args[++i] : a.slice(2);
      if (!spec) return fail("nmap: option requires an argument -- 'p'");
      ports = spec === "-" ? null : spec.split(",").flatMap((p) => {
        const [s, e] = p.split("-").map(Number);
        return e ? Array.from({ length: e - s + 1 }, (_, k) => s + k) : [s];
      });
    } else if (a === "-iL") listFile = args[++i];
    else if (a === "-oN" || a === "-oG") outFile = args[++i];
    else if (a.startsWith("--script")) {
      return fail("sim: NSE scripts aren't simulated here. They can be intrusive; run them only with explicit authorisation.", 1, "info");
    } else if (a.startsWith("-")) return fail([`nmap: unrecognized option '${a}'`, "See the output of nmap -h for a summary of options."]);
    else targets.push(a);
  }
  if (listFile) {
    const input = readTargets(ctx, { file: listFile });
    if ("error" in input) return fail(`Failed to open input file ${listFile} for reading`);
    targets.push(...input.targets);
  }
  if (targets.length === 0) return fail(["WARNING: No targets were specified, so 0 hosts scanned.", "Nmap done: 0 IP addresses (0 hosts up) scanned in 0.04 seconds"]);

  const world = ctx.world;
  const out: string[] = [`Starting Nmap 7.95 ( https://nmap.org ) at ${formatNmapStart(ctx.now)}`];
  const stderr: OutputLine[] = [];
  let up = 0;
  let scanned = 0;
  for (const raw of targets) {
    const name = normaliseHostInput(raw);
    const host = /^\d+\.\d+\.\d+\.\d+$/.test(name) ? findHostByIp(world, name) : findHost(world, name);
    if (!host || resolve(world, host.name).nxdomain || (!/^\d/.test(name) && !isUnderRoot(world, name))) {
      if (!isUnderRoot(world, name) && !/^\d/.test(name)) stderr.push(info(`sim: only ${scopeText(world)} exists in this simulation.`));
      out.push(`Failed to resolve "${name}".`);
      continue;
    }
    const blocked = scopeCheck(ctx, host, "nmap");
    if (blocked) { stderr.push(blocked); continue; }
    ctx.events.push({ type: "scan", host: host.name });
    scanned++;
    up++;
    const ip = resolve(world, host.name).addresses[0] ?? name;
    const open = (host.ports ?? []).filter((p) => (ports ? ports.includes(p.port) : top >= 1000 || TOP_100.has(p.port)));
    const totalScanned = ports ? ports.length : top;
    out.push(`Nmap scan report for ${host.name} (${ip})`, `Host is up (0.0${stableBetween(host.name, 11, 89)}s latency).`);
    const hidden = totalScanned - open.length;
    if (hidden > 0 && !(ports && ports.length <= 10)) out.push(`Not shown: ${hidden} filtered tcp ports (no-response)`);
    const rows = open.map((p) => [`${p.port}/tcp`, "open", versions ? p.serviceV ?? p.service : p.service, versions ? p.version ?? "" : ""]);
    if (ports && ports.length <= 10) {
      for (const p of ports) if (!open.some((o) => o.port === p)) rows.push([`${p}/tcp`, "filtered", "unknown", ""]);
      rows.sort((a, b) => parseInt(a[0]) - parseInt(b[0]));
    }
    if (rows.length) {
      const w0 = Math.max(4, ...rows.map((r) => r[0].length));
      const w2 = Math.max(7, ...rows.map((r) => r[2].length));
      out.push(`${"PORT".padEnd(w0)} STATE ${versions ? `${"SERVICE".padEnd(w2)} VERSION` : "SERVICE"}`);
      for (const r of rows) out.push(`${r[0].padEnd(w0)} ${r[1].padEnd(5)} ${versions ? `${r[2].padEnd(w2)} ${r[3]}`.trimEnd() : r[2]}`);
    } else {
      out.push(`All ${totalScanned} scanned ports on ${host.name} (${ip}) are in ignored states.`);
    }
    out.push("");
  }
  if (versions && scanned) out.push("Service detection performed. Please report any incorrect results at https://nmap.org/submit/ .");
  const secs = (scanned * (versions ? 12 : 3) + stableBetween(ctx.commandLine, 10, 99) / 100).toFixed(2);
  out.push(`Nmap done: ${scanned} IP address${scanned === 1 ? "" : "es"} (${up} host${up === 1 ? "" : "s"} up) scanned in ${secs} seconds`);
  if (outFile) {
    const problem = writeFileLines(ctx.state, outFile, out, false);
    if (problem) stderr.push(err(problem));
  }
  return { stdout: out, stderr, exitCode: 0 };
};
