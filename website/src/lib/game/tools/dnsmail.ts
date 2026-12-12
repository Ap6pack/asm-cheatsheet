import { writeFileLines } from "../shell/fs";
import { err, fail, info, type CommandHandler, type OutputLine } from "../shell/types";
import {
  apexFor,
  DEPRECATED_PROTOCOLS,
  findHost,
  isUnderRoot,
  normaliseHostInput,
  passiveSubdomains,
  resolve,
  roots,
  scopeText,
  stableBetween,
  tlsProtocols,
} from "../world";
import { transferEvents, zoneTransfer } from "./dns";
import { scopeCheck } from "./probe";

/**
 * World 7's tools: dnsrecon (a zone's records and zone transfers),
 * theHarvester (e-mail addresses and hosts from public sources) and
 * testssl.sh (which TLS versions a server still offers).
 */

const pad2 = (n: number) => String(n).padStart(2, "0");
const stamp = (d: Date) =>
  `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())} ${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}:${pad2(d.getUTCSeconds())}`;

// ---- dnsrecon ----

export const dnsrecon: CommandHandler = (args, ctx) => {
  let domain: string | undefined;
  let type = "std";
  let withAxfr = false;
  let nsOnly: string | undefined;
  let jsonFile: string | undefined;
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    const next = () => args[++i] ?? "";
    if (a === "-d" || a === "--domain") domain = next();
    else if (a === "-t" || a === "--type") type = next().toLowerCase();
    else if (a === "-a") withAxfr = true;
    else if (a === "-n" || a === "--name_server") nsOnly = next();
    else if (a === "-j" || a === "--json") jsonFile = next();
    else if (["-c", "--csv", "-x", "--xml", "--threads", "--lifetime", "-D", "--dictionary"].includes(a)) next();
    else if (a === "-v" || a === "--verbose" || a === "-s" || a === "-k" || a === "-w" || a === "-z") continue;
    else if (a === "-h" || a === "--help") return fail(info("Usage: dnsrecon -d <domain> [-t std|axfr] [-a] [-n nameserver]").text, 0, "info");
    else return fail(`dnsrecon: error: unrecognized arguments: ${a}`, 2);
  }
  if (!domain) return fail("dnsrecon: error: a domain is required (-d example.com)", 2);
  const types = type.split(",").map((t) => t.trim());
  const unknown = types.find((t) => !["std", "axfr"].includes(t));
  if (unknown) return fail(info(`sim: this simulation's dnsrecon supports -t std and -t axfr (not ${unknown}).`).text, 1, "info");

  const world = ctx.world;
  const zone = normaliseHostInput(domain);
  if (!roots(world).includes(zone)) {
    return { stdout: [`[-] Could not resolve domain: ${zone}`], stderr: [info(`sim: this simulated internet only contains ${scopeText(world)}.`)], exitCode: 1 };
  }
  const apex = apexFor(world, zone);
  const nsHosts = (apex.ns ?? []).map((n) => ({ name: n, host: findHost(world, n) }));
  const ipOf = (n: string) => findHost(world, n)?.dns.a?.[0] ?? resolve(world, n).addresses[0] ?? "";
  const out: string[] = [];
  const soa = apex.ns?.[0] ?? `ns1.${zone}`;
  const recordEvents = (types: string[]) => types.forEach((rtype) => ctx.events.push({ type: "record", name: zone, rtype }));

  if (types.includes("std")) {
    out.push(`[*] std: Performing General Enumeration against: ${zone}...`);
    out.push(`[-] DNSSEC is not configured for ${zone}`);
    out.push(`[*] \t SOA ${soa} ${ipOf(soa)}`);
    nsHosts.forEach((n) => out.push(`[*] \t NS ${n.name} ${ipOf(n.name)}`));
    (apex.mx ?? []).map((m) => m.replace(/^\d+\s+/, "")).forEach((m) => out.push(`[*] \t MX ${m} ${ipOf(m)}`));
    (apex.a ?? []).forEach((ip) => out.push(`[*] \t A ${zone} ${ip}`));
    (apex.txt ?? []).forEach((t) => out.push(`[*] \t TXT ${zone} ${t}`));
    out.push("[*] Enumerating SRV Records");
    out.push(`[-] No SRV Records Found for ${zone}`);
    recordEvents(["SOA", "NS", "MX", "A", "TXT"]);
    const hosts = [...nsHosts.map((n) => n.name), ...(apex.mx ?? []).map((m) => m.replace(/^\d+\s+/, ""))].filter((n) => findHost(world, n));
    hosts.forEach((h) => ctx.events.push({ type: "resolve", host: h }));
  }

  if (types.includes("axfr") || withAxfr) {
    out.push(`[*] Checking for Zone Transfer for ${zone} name servers`);
    out.push("[*] Resolving SOA Record");
    out.push(`[+] \t SOA ${soa} ${ipOf(soa)}`);
    out.push("[*] Resolving NS Records");
    out.push("[*] NS Servers found:");
    nsHosts.forEach((n) => out.push(`[+] \t NS ${n.name} ${ipOf(n.name)}`));
    out.push("[*] Removing any duplicate NS server IP Addresses...");
    recordEvents(["SOA", "NS"]);
    const servers = nsOnly ? nsHosts.filter((n) => n.name === normaliseHostInput(nsOnly!) || ipOf(n.name) === nsOnly) : nsHosts;
    let transferred = false;
    for (const n of servers) {
      const ip = ipOf(n.name);
      out.push("[*]  ", `[*] Trying NS server ${ip}`, `[+] ${ip} Has port 53 TCP Open`);
      const records = zoneTransfer(world, zone, n.host);
      if (!records) {
        out.push("[-] Zone Transfer Failed (Zone transfer error: REFUSED)");
        continue;
      }
      out.push("[+] Zone Transfer was successful!!");
      for (const [name, , t, v] of records) {
        if (t === "SOA") continue;
        const value = v.replace(/\.$/, "").replace(/^"|"$/g, "");
        if (t === "NS" && name === zone) out.push(`[*] \t NS ${value} ${ipOf(value)}`);
        else if (t === "MX") out.push(`[*] \t MX ${value.replace(/^\d+ /, "")} ${ipOf(value.replace(/^\d+ /, ""))}`);
        else out.push(`[*] \t ${t} ${name} ${value}`);
      }
      if (!transferred) transferEvents(ctx, zone, records);
      transferred = true;
    }
  }

  const stderr: OutputLine[] = [];
  if (jsonFile) {
    const problem = writeFileLines(ctx.state, jsonFile, [JSON.stringify(out.filter((l) => l.startsWith("[*] \t")).map((l) => l.slice(5).trim()))], false);
    if (problem) stderr.push(err(`[-] ${problem}`));
    else out.push(`[*] Saving records to JSON file: ${jsonFile}`);
  }
  return { stdout: out, stderr, exitCode: 0 };
};

// ---- theHarvester ----

const HOST_SOURCES = ["crtsh", "certspotter", "hackertarget", "otx", "rapiddns", "urlscan"];
const SEARCH_SOURCES = ["bing", "duckduckgo", "yahoo"];

export const theHarvester: CommandHandler = (args, ctx) => {
  let domain: string | undefined;
  let sources: string[] = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    const next = () => args[++i] ?? "";
    if (a === "-d" || a === "--domain") domain = next();
    else if (a === "-b" || a === "--source") sources = next().toLowerCase().split(",").map((s) => s.trim()).filter(Boolean);
    else if (["-l", "--limit", "-S", "--start", "-f", "--filename", "-p", "--proxies", "-e", "--dns-server"].includes(a)) next();
    else if (a === "-n" || a === "--dns-lookup" || a === "-r" || a === "-c" || a === "-q" || a === "--quiet" || a === "-v") continue;
    else if (a === "-h" || a === "--help") return fail(info("Usage: theHarvester -d <domain> -b <source[,source]|all> [-l limit]").text, 0, "info");
    else return fail(`theHarvester: error: unrecognized arguments: ${a}`, 2);
  }
  if (!domain) return fail("theHarvester: error: the following arguments are required: -d/--domain", 2);
  if (sources.length === 0) return fail(info("sim: choose sources with -b, such as -b crtsh,duckduckgo,bing or -b all").text, 1, "info");
  const all = sources.includes("all");
  const bad = sources.find((s) => s !== "all" && !HOST_SOURCES.includes(s) && !SEARCH_SOURCES.includes(s));
  if (bad) return fail([`[!] Invalid source: ${bad}`, `Sources: ${[...SEARCH_SOURCES, ...HOST_SOURCES].sort().join(", ")}`], 1);

  const world = ctx.world;
  const target = normaliseHostInput(domain);
  const out: string[] = [
    "*******************************************************************",
    "*                                                                 *",
    "* theHarvester 4.6.0                                              *",
    "*                                                                 *",
    "*******************************************************************",
    "",
    `[*] Target: ${target}`,
    "",
  ];
  const used = all ? [...SEARCH_SOURCES, ...HOST_SOURCES] : sources;
  for (const s of used) out.push(`[*] Searching ${s[0].toUpperCase()}${s.slice(1)}.`);
  out.push("");
  if (!roots(world).includes(target)) {
    out.push("[*] No IPs found.", "", "[*] No emails found.", "", "[*] No hosts found.");
    return { stdout: out, stderr: [info(`sim: this simulated internet only contains ${scopeText(world)}.`)], exitCode: 0 };
  }
  const search = used.some((s) => SEARCH_SOURCES.includes(s));
  const certs = used.some((s) => HOST_SOURCES.includes(s));
  const emails = (world.people ?? [])
    .filter((p) => p.email.endsWith(`@${target}`) && (all || used.includes(p.source)))
    .map((p) => p.email)
    .sort();
  const hostNames = new Set<string>();
  if (certs) passiveSubdomains(world, target).forEach((h) => hostNames.add(h));
  if (search) world.hosts.filter((h) => h.searchIndexed && h.name.endsWith(`.${target}`)).forEach((h) => hostNames.add(h.name));
  const hosts = [...hostNames].sort();
  const ips = [...new Set(hosts.flatMap((h) => resolve(world, h).addresses))].sort();

  if (ips.length) out.push(`[*] IPs found: ${ips.length}`, "-------------------", ...ips, "");
  else out.push("[*] No IPs found.", "");
  if (emails.length) out.push(`[*] Emails found: ${emails.length}`, "----------------------", ...emails, "");
  else out.push("[*] No emails found.", "");
  if (hosts.length) {
    out.push(`[*] Hosts found: ${hosts.length}`, "---------------------");
    for (const h of hosts) {
      const addr = resolve(world, h).addresses[0];
      out.push(addr ? `${h}:${addr}` : h);
    }
    ctx.events.push({ type: "discover", hosts, via: "harvest" });
  } else out.push("[*] No hosts found.");
  return { stdout: out, stderr: [], exitCode: 0 };
};

// ---- testssl.sh ----

const VALUE_FLAGS = ["--color", "--warnings", "--jsonfile", "--logfile", "--csvfile", "--htmlfile", "-oA", "-oJ", "-oL", "--connect-timeout", "--openssl-timeout"];

function protocolLine(proto: string, offered: boolean): string {
  const label = proto.padEnd(10, " ");
  if (proto.startsWith("SSL")) return ` ${label} ${offered ? "offered (NOT ok)" : "not offered (OK)"}`;
  if (proto === "TLS 1" || proto === "TLS 1.1") return ` ${label} ${offered ? "offered (deprecated)" : "not offered"}`;
  if (proto === "TLS 1.2") return ` ${label} ${offered ? "offered (OK)" : "not offered"}`;
  return ` ${label} ${offered ? "offered (OK): final" : "not offered and downgraded to a weaker protocol"}`;
}

export const testssl: CommandHandler = (args, ctx) => {
  let protocolsOnly = false;
  let quiet = false;
  let target: string | undefined;
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    const [flag] = a.split("=", 1);
    if (a === "-p" || a === "--protocols") protocolsOnly = true;
    else if (a === "--quiet" || a === "-q") quiet = true;
    else if (VALUE_FLAGS.includes(flag)) {
      if (!a.includes("=")) i++;
    } else if (["-U", "--vulnerable", "-S", "--server-defaults", "-E", "-e", "--fast", "--sneaky", "-s", "--std", "-h", "--header", "--ip=one", "--wide"].includes(a)) continue;
    else if (a.startsWith("-")) return fail(`Fatal error: ${a} is an unknown option`, 255);
    else target = a;
  }
  if (!target) return fail(info("Usage: testssl.sh [--protocols] [--quiet] <host[:port] | URL>").text, 1, "info");

  const world = ctx.world;
  const portMatch = /:(\d+)(?:\/|$)/.exec(target.replace(/^[a-z]+:\/\//, ""));
  const port = portMatch ? portMatch[1] : "443";
  const name = normaliseHostInput(target);
  const host = findHost(world, name);
  const stderr: OutputLine[] = [];
  if (!isUnderRoot(world, name)) return fail([`No IPv4/IPv6 address(es) for '${name}' available`, info(`sim: this simulated internet only contains ${scopeText(world)}.`).text], 245);
  if (!host || resolve(world, name).nxdomain || resolve(world, name).servfail) return fail(`No IPv4/IPv6 address(es) for '${name}' available`, 245);
  const blocked = scopeCheck(ctx, host, "testssl.sh");
  if (blocked) return { stdout: [], stderr: [blocked], exitCode: 1 };
  const ip = resolve(world, name).addresses[0];
  if (host.internal || !host.http) return fail(["Oops: TCP connect problem", `Unable to open a socket to ${ip}:${port}.`], 246);
  if (host.http.scheme !== "https" || port !== String(host.http.port ?? 443)) {
    return fail(`${ip}:${port} doesn't seem to be a TLS/SSL enabled server`, 249);
  }
  ctx.events.push({ type: "probe", host: host.name });

  const offered = tlsProtocols(host);
  const deprecated = offered.filter((p) => DEPRECATED_PROTOCOLS.includes(p));
  ctx.events.push({ type: "tls", host: host.name, issues: deprecated.length ? ["deprecated"] : [] });
  const banner = `-->> ${ip}:${port} (${host.name}) <<--`;
  const out: string[] = [];
  if (!quiet) {
    out.push(
      "",
      "###########################################################",
      "    testssl.sh version 3.2.1 from https://testssl.sh/",
      "###########################################################",
      ""
    );
  }
  out.push(` Start ${stamp(ctx.now)}        ${banner}`, "", ` rDNS (${ip}):    --`, " Service detected:       HTTP", "", "");
  out.push(" Testing protocols via sockets except NPN+ALPN ", "");
  for (const p of ["SSLv2", "SSLv3", "TLS 1", "TLS 1.1", "TLS 1.2", "TLS 1.3"]) out.push(protocolLine(p, offered.includes(p)));
  out.push(" NPN/SPDY   not offered", ` ALPN/HTTP2 ${offered.includes("TLS 1.3") ? "h2, http/1.1 (offered)" : "http/1.1 (offered)"}`, "");
  if (!protocolsOnly) {
    const caps = deprecated.map((p) => `Grade capped to ${p.startsWith("SSL") ? "F" : "B"}. ${p === "TLS 1" ? "TLS 1.0" : p} offered`);
    const grade = deprecated.some((p) => p.startsWith("SSL")) ? "F" : deprecated.length ? "B" : "A";
    out.push(
      "",
      " Rating (experimental) ",
      "",
      " Rating specs (not complete)  SSL Labs's 'SSL Server Rating Guide' (version 2009q from 2020-01-30)",
      " Specification documentation  https://github.com/ssllabs/research/wiki/SSL-Server-Rating-Guide",
      "",
      ` Overall Grade                ${grade}`,
      ...caps.map((c, i) => `${i === 0 ? " Grade cap reasons            " : "                              "}${c}`),
      ""
    );
  }
  out.push("", ` Done ${stamp(new Date(ctx.now.getTime() + stableBetween(host.name, 8, 40) * 1000))} [  ${stableBetween(host.name, 8, 40)}s] ${banner}`, "");
  return { stdout: out, stderr, exitCode: 0 };
};
