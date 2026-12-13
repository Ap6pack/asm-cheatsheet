import { writeFileLines } from "../shell/fs";
import { err, fail, info, type CommandHandler, type GameEvent, type OutputLine } from "../shell/types";
import { findHost, formatDigWhen, isUnderRoot, normaliseHostInput, ptrLookup, resolve, stableBetween, scopeText, roots, rootFor, apexFor, isLapsed, zoneRecords } from "../world";
import type { GameWorld, WorldHost } from "../types";
import { flagString, parseGoFlags, readTargets } from "./args";

/** DNS lookups: dig, and dnsx for resolving lists. */

const TYPES = ["A", "AAAA", "CNAME", "MX", "TXT", "NS", "SOA", "ANY", "AXFR"];

/** The owned zone `server` (a name or address) is an authoritative nameserver for, if any. */
function serverZone(world: GameWorld, server: string): { zone: string; host?: WorldHost } | null {
  const s = normaliseHostInput(server);
  for (const zone of roots(world)) {
    for (const ns of apexFor(world, zone).ns ?? []) {
      const host = findHost(world, ns);
      if (ns === s || host?.dns.a?.includes(s)) return { zone, host };
    }
  }
  return null;
}

/** A zone transfer, as dig axfr and dnsrecon -t axfr make it. Null when the server refuses. */
export function zoneTransfer(world: GameWorld, zone: string, server: WorldHost | undefined): [string, number, string, string][] | null {
  if (!server?.axfr || !(apexFor(world, zone).ns ?? []).includes(server.name)) return null;
  return zoneRecords(world, zone);
}

/** Report the hosts a transfer revealed. */
export function transferEvents(ctx: { world: GameWorld; events: GameEvent[] }, zone: string, records: [string, number, string, string][]) {
  const hosts = [...new Set(records.map((r) => r[0]).filter((n) => findHost(ctx.world, n)))];
  if (hosts.length) ctx.events.push({ type: "discover", hosts, via: "axfr" });
  ctx.events.push({ type: "record", name: zone, rtype: "AXFR" });
}

export const dig: CommandHandler = (args, ctx) => {
  let short = false;
  let answerOnly = false;
  let type = "A";
  let name: string | undefined;
  let server: string | undefined;
  const positionals: string[] = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === "+short") short = true;
    else if (a === "+noall") answerOnly = true;
    else if (a.startsWith("@")) server = a.slice(1);
    else if (a === "+answer" || a.startsWith("+")) continue;
    else if (a === "-t") type = (args[++i] ?? "A").toUpperCase();
    else if (a.startsWith("-")) return fail(`Invalid option: ${a}`);
    else positionals.push(a);
  }
  // As in dig, a record type can come before or after the name: dig NS example.com, dig example.com NS.
  for (const p of positionals) {
    if (TYPES.includes(p.toUpperCase()) && positionals.length > 1) type = p.toUpperCase();
    else name = p;
  }
  if (!name) return fail(info("Usage: dig <name> [type] [+short]  e.g. dig www.example.com").text, 1, "info");

  const world = ctx.world;
  const fqdn = normaliseHostInput(name);
  const stderr: OutputLine[] = [];
  if (!isUnderRoot(world, fqdn) && !fqdn.startsWith("_dmarc.")) stderr.push(info(`sim: this simulated internet only contains ${scopeText(world)}.`));
  const parent = server ? serverZone(world, server) : null;
  const header = `; <<>> DiG 9.18.39 <<>> ${args.join(" ")}`;

  if (type === "AXFR") {
    const zone = rootFor(world, fqdn) === fqdn ? fqdn : null;
    const records = zone && parent?.zone === zone ? zoneTransfer(world, zone, parent.host) : null;
    ctx.events.push({ type: "record", name: fqdn, rtype: "AXFR" });
    if (!records) {
      const hint = !server
        ? info("sim: ask one of the zone's nameservers directly: dig axfr <zone> @<nameserver> (find them with dig NS <zone>)")
        : null;
      return { stdout: short ? [] : [header, ";; global options: +cmd", "; Transfer failed."], stderr: hint ? [...stderr, hint] : stderr, exitCode: 0 };
    }
    transferEvents(ctx, fqdn, records);
    const lines = records.map(([n, ttl, t, v]) => `${n}.\t${ttl}\tIN\t${t}\t${v}`);
    lines.push(lines[0]);
    if (short) return { stdout: records.map((r) => r[3]), stderr, exitCode: 0 };
    return {
      stdout: [
        header,
        ";; global options: +cmd",
        ...lines,
        `;; Query time: ${stableBetween(fqdn, 20, 60)} msec`,
        `;; SERVER: ${parent!.host!.dns.a?.[0]}#53(${parent!.host!.name}) (TCP)`,
        `;; WHEN: ${formatDigWhen(ctx.now)}`,
        `;; XFR size: ${lines.length} records (messages 1, bytes ${lines.join("").length + 40})`,
      ],
      stderr,
      exitCode: 0,
    };
  }

  const host = findHost(world, fqdn);
  const isApex = roots(world).includes(fqdn);
  const res = resolve(world, fqdn);
  const nx = !isApex && res.nxdomain;
  if (host) ctx.events.push({ type: "resolve", host: host.name });
  if (res.wildcard) ctx.events.push({ type: "wildcard", name: fqdn });
  ctx.events.push({ type: "record", name: fqdn, rtype: type });

  const answers: string[] = [];
  const authority: string[] = [];
  const rec = (n: string, ttl: number, t: string, v: string) => `${n}.\t${ttl}\tIN\t${t}\t${v}`;
  const dmarcRoot = fqdn.startsWith("_dmarc.") ? fqdn.slice(7) : null;
  let status = nx ? "NXDOMAIN" : "NOERROR";
  // Asking the parent zone's nameserver about a delegated name gets a referral, even if the child zone is gone.
  const referral = !!(host?.delegation && parent && rootFor(world, fqdn) === parent.zone);
  if (dmarcRoot && roots(world).includes(dmarcRoot)) {
    const dmarc = apexFor(world, dmarcRoot).dmarc;
    if (type === "TXT" && dmarc) answers.push(rec(fqdn, 3600, "TXT", `"${dmarc}"`));
    if (!dmarc) status = "NXDOMAIN";
  } else if (referral) {
    host!.delegation!.ns.forEach((ns) => authority.push(rec(fqdn, 172800, "NS", `${ns}.`)));
  } else if (res.servfail) {
    status = "SERVFAIL";
  } else if (isApex) {
    const apex = apexFor(world, fqdn);
    if (type === "MX") apex.mx?.forEach((v) => answers.push(rec(fqdn, 3600, "MX", `${v}.`)));
    else if (type === "TXT") apex.txt?.forEach((v) => answers.push(rec(fqdn, 3600, "TXT", `"${v}"`)));
    else if (type === "NS") apex.ns?.forEach((v) => answers.push(rec(fqdn, 86400, "NS", `${v}.`)));
    else if (type === "A") apex.a?.forEach((v) => answers.push(rec(fqdn, 300, "A", v)));
  } else if (host && !nx) {
    if (type === "NS" && host.delegation) host.delegation.ns.forEach((ns) => answers.push(rec(fqdn, 86400, "NS", `${ns}.`)));
    else if (type === "TXT") host.dns.txt?.forEach((v) => answers.push(rec(fqdn, 300, "TXT", `"${v}"`)));
    else if (res.cname && (type === "A" || type === "CNAME" || type === "ANY")) {
      answers.push(rec(fqdn, 300, "CNAME", `${res.cname}.`));
      if (type !== "CNAME") res.addresses.forEach((ip) => answers.push(rec(res.cname!, 60, "A", ip)));
    } else if (type === "A" || type === "ANY") res.addresses.forEach((ip) => answers.push(rec(fqdn, 300, "A", ip)));
  } else if (res.wildcard && (type === "A" || type === "ANY")) {
    res.addresses.forEach((ip) => answers.push(rec(fqdn, 300, "A", ip)));
  }

  if (short) {
    return { stdout: (referral ? authority : answers).map((l) => l.split("\t").at(-1)!), stderr, exitCode: 0 };
  }
  const zone = rootFor(world, fqdn) ?? rootFor(world, dmarcRoot ?? "") ?? world.rootDomain;
  // A lapsed domain has no zone of its own: the answer comes from its parent, the TLD.
  const soa = isLapsed(world, zone)
    ? `${zone.split(".").slice(-1)[0]}.\t86400\tIN\tSOA\ta.iana-servers.net. nstld.iana.org. 2027041200 1800 900 604800 86400`
    : `${zone}.\t900\tIN\tSOA\t${apexFor(world, zone).ns?.[0] ?? `ns1.${zone}`}. hostmaster.${zone}. 2026120701 7200 900 1209600 900`;
  if (answers.length === 0 && authority.length === 0 && status !== "SERVFAIL") authority.push(soa);
  if (answerOnly) return { stdout: answers, stderr, exitCode: 0 };
  const serverLine = parent?.host ? `${parent.host.dns.a?.[0]}#53(${parent.host.name}) (UDP)` : "127.0.0.53#53(127.0.0.53) (UDP)";
  const out = [
    header,
    ";; global options: +cmd",
    ";; Got answer:",
    `;; ->>HEADER<<- opcode: QUERY, status: ${status}, id: ${stableBetween(fqdn + type, 1000, 65000)}`,
    `;; flags: qr rd${parent && !referral ? " aa" : " ra"}; QUERY: 1, ANSWER: ${answers.length}, AUTHORITY: ${authority.length}, ADDITIONAL: 1`,
    ...(referral ? [";; WARNING: recursion requested but not available"] : []),
    "",
    ";; QUESTION SECTION:",
    `;${fqdn}.\t\tIN\t${type}`,
    "",
    ...(answers.length ? [";; ANSWER SECTION:", ...answers, ""] : []),
    ...(authority.length ? [";; AUTHORITY SECTION:", ...authority, ""] : []),
    `;; Query time: ${stableBetween(fqdn, 8, 40)} msec`,
    `;; SERVER: ${serverLine}`,
    `;; WHEN: ${formatDigWhen(ctx.now)}`,
    `;; MSG SIZE  rcvd: ${60 + answers.join("").length}`,
  ];
  return { stdout: out, stderr, exitCode: 0 };
};

export const dnsx: CommandHandler = (args, ctx) => {
  const parsed = parseGoFlags(args, {
    l: { value: true, aliases: ["list"] },
    d: { value: true, aliases: ["domain"] },
    w: { value: true, aliases: ["wordlist"] },
    ptr: {},
    silent: {},
    a: {},
    cname: {},
    resp: { aliases: ["re"] },
    "resp-only": { aliases: ["ro"] },
    nc: { aliases: ["no-color"] },
    o: { value: true, aliases: ["output"] },
    r: { value: true, aliases: ["resolver"] },
  });
  if ("error" in parsed) return fail(`[FTL] Could not read flags: ${parsed.error}`);
  const wordlist = flagString(parsed, "w");
  const domains = flagString(parsed, "d");
  // With -w, -d names the domain(s) to brute-force: every word becomes word.domain.
  const input = wordlist
    ? readTargets(ctx, { file: wordlist })
    : readTargets(ctx, { file: flagString(parsed, "l"), targets: domains });
  if ("error" in input) return fail(`[FTL] Could not read input file: ${input.error}`);
  if (wordlist) {
    if (!domains) return fail("[FTL] -w (wordlist) needs -d with the domain to brute-force");
    input.targets = domains.split(",").flatMap((d) => input.targets.map((w) => `${w}.${d.trim()}`));
  }
  if (input.targets.length === 0) return fail("dnsx needs names: -l subs.txt, or pipe them in (subfinder ... | dnsx)", 1, "info");

  const world = ctx.world;
  if (parsed.flags.has("ptr")) {
    const out: string[] = [];
    const found: string[] = [];
    for (const raw of input.targets) {
      const ip = raw.trim();
      const name = ptrLookup(world, ip);
      if (!name) continue;
      found.push(name);
      ctx.events.push({ type: "resolve", host: name });
      if (parsed.flags.has("resp-only")) out.push(name);
      else out.push(parsed.flags.has("resp") ? `${ip} [PTR] [${name}]` : ip);
    }
    if (found.length) ctx.events.push({ type: "discover", hosts: found, via: "ptr" });
    const stderr: OutputLine[] = [];
    const file = flagString(parsed, "o");
    if (file) {
      const problem = writeFileLines(ctx.state, file, out, false);
      if (problem) stderr.push(err(`[ERR] ${problem}`));
    }
    return { stdout: out, stderr, exitCode: 0 };
  }
  const wantCname = parsed.flags.has("cname");
  const wantA = parsed.flags.has("a") || !wantCname;
  const resp = parsed.flags.has("resp");
  const respOnly = parsed.flags.has("resp-only");
  const out: string[] = [];
  for (const raw of input.targets) {
    const name = normaliseHostInput(raw);
    const host = findHost(world, name);
    if (host) ctx.events.push({ type: "resolve", host: host.name });
    const res = resolve(world, name);
    if (res.nxdomain) continue;
    if (wantCname && res.cname) {
      if (respOnly) out.push(res.cname);
      else out.push(resp ? `${name} [CNAME] [${res.cname}]` : name);
    }
    if (wantA && res.addresses.length && !(wantCname && !parsed.flags.has("a"))) {
      if (respOnly) out.push(...res.addresses);
      else out.push(resp ? `${name} [A] [${res.addresses.join(",")}]` : name);
    }
  }
  const stderr: OutputLine[] = [];
  const file = flagString(parsed, "o");
  if (file) {
    const problem = writeFileLines(ctx.state, file, out, false);
    if (problem) stderr.push(err(`[ERR] ${problem}`));
  }
  return { stdout: [...new Set(out)], stderr, exitCode: 0 };
};
