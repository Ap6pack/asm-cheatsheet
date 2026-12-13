import { fail, info, type CommandHandler } from "../shell/types";
import type { GameWorld, WorldHost, WorldPort } from "../types";
import { inCidr, isUnderRoot, scopeText } from "../world";
import { servedCertificate } from "./expansion";

/**
 * World 8's tool: the shodan CLI, which reads what Shodan's internet-wide
 * scanners recorded about a host. It never touches the target, and what it
 * shows may be weeks old: `indexed` in the world holds that snapshot.
 */

interface Record {
  host: WorldHost;
  ip: string;
  org: string;
  ports: WorldPort[];
  lastSeen: string;
}

/** Hosts Shodan has a record for: the organisation's own public hosts with services. */
function records(world: GameWorld): Record[] {
  const out: Record[] = [];
  for (const host of world.hosts) {
    if (host.internal || host.vendor || host.cloud || host.dns.cname || host.dns.nxdomain) continue;
    const ip = host.dns.a?.[0];
    if (!ip) continue;
    const ports = host.indexed?.ports ?? host.ports ?? [];
    if (ports.length === 0) continue;
    // Shodan's organisation is whoever holds the address: the owner's netblock, or the hosting provider.
    const org = (world.netblocks ?? []).find((b) => inCidr(ip, b.cidr))?.org
      ?? (world.providers ?? []).find((p) => inCidr(ip, p.cidr))?.name
      ?? "Unknown";
    out.push({ host, ip, org, ports, lastSeen: host.indexed?.lastSeen ?? world.clock.slice(0, 10) });
  }
  return out;
}

/** "nginx 1.26.2", "Remote Desktop Protocol": the product line Shodan prints for a port. */
function product(host: WorldHost, port: WorldPort): string {
  if (port.version) return port.version;
  if ((port.port === 80 || port.port === 443) && host.http?.server) return host.http.server;
  return port.serviceV ?? port.service;
}

/** The first lines of the banner, as `shodan search` prints its data field. */
function banner(host: WorldHost, port: WorldPort): string {
  const web = host.http && (port.port === 80 || port.port === 443 || port.port === host.http.port);
  if (web) return `HTTP/1.1 ${host.http!.status} ${host.http!.status === 200 ? "OK" : ""}`.trim() + (host.http!.server ? `\\r\\nServer: ${host.http!.server}` : "");
  return product(host, port);
}

function matches(world: GameWorld, r: Record, port: WorldPort | null, filters: [string, string][], words: string[]): boolean {
  const text = [r.host.http?.title, r.host.http?.server, ...(r.host.http?.tech ?? []), ...r.ports.map((p) => product(r.host, p))].join(" ").toLowerCase();
  for (const [key, value] of filters) {
    const v = value.toLowerCase();
    if (key === "net" && !inCidr(r.ip, value)) return false;
    if (key === "ip" && r.ip !== value) return false;
    if (key === "org" && !r.org.toLowerCase().includes(v)) return false;
    if (key === "hostname" && !(r.host.name === v || r.host.name.endsWith(`.${v}`))) return false;
    if (key === "port" && !(port ? String(port.port) === value : r.ports.some((p) => String(p.port) === value))) return false;
    if ((key === "product" || key === "http.title" || key === "title") && !text.includes(v)) return false;
    if (key === "http.favicon.hash" && String(r.host.http?.favicon ?? "") !== value) return false;
    if (key === "http.html" && !(r.host.http?.body ?? r.host.http?.title ?? "").toLowerCase().includes(v)) return false;
    if (key === "ssl" || key === "ssl.cert.subject.o" || key === "ssl.cert.subject.cn") {
      const cert = r.host.http?.scheme === "https" ? servedCertificate(r.host) : undefined;
      const names = cert?.names ?? [r.host.name];
      const org = (cert?.org ?? "").toLowerCase();
      if (!cert) return false;
      if (key === "ssl" && !org.includes(v) && !names.some((n) => n.includes(v))) return false;
      if (key === "ssl.cert.subject.o" && !org.includes(v)) return false;
      if (key === "ssl.cert.subject.cn" && names[0] !== v) return false;
    }
    // Web filters only match the web port's banner.
    const webPort = r.host.http ? r.host.http.port ?? (r.host.http.scheme === "https" ? 443 : 80) : undefined;
    if (["http.favicon.hash", "http.html", "http.title", "title"].includes(key) && port && port.port !== webPort) return false;
    if (key.startsWith("ssl") && port && port.port !== webPort) return false;
  }
  return words.every((w) => text.includes(w.toLowerCase()) || r.host.name.includes(w.toLowerCase()));
}

const FILTERS = ["net", "ip", "org", "hostname", "port", "product", "http.title", "title", "http.favicon.hash", "http.html", "ssl", "ssl.cert.subject.o", "ssl.cert.subject.cn"];

function parseQuery(args: string[]): { filters: [string, string][]; words: string[] } | { error: string } {
  const filters: [string, string][] = [];
  const words: string[] = [];
  for (const a of args) {
    const m = /^([a-z.]+):(-?.+)$/.exec(a);
    if (!m) {
      words.push(a.replace(/^"|"$/g, ""));
      continue;
    }
    if (!FILTERS.includes(m[1])) return { error: `sim: the filter ${m[1]}: isn't simulated. Try net:, org:, hostname:, port:, product:, ssl:, http.html: or http.favicon.hash:.` };
    filters.push([m[1], m[2].replace(/^"|"$/g, "")]);
  }
  if (filters.length === 0 && words.length === 0) return { error: "Error: Missing search query" };
  return { filters, words };
}

export const shodan: CommandHandler = (args, ctx) => {
  const [sub, ...rest] = args;
  const world = ctx.world;
  if (!sub || sub === "-h" || sub === "--help") {
    return fail(["Usage: shodan [OPTIONS] COMMAND [ARGS]...", "", "Commands:", "  count   Returns the number of results for a search", "  host    View all available information for an IP address", "  info    Shows general information about your account", "  search  Search the Shodan database"], 0, "info");
  }
  if (sub === "init") return { stdout: ["Successfully initialized"], stderr: [info("sim: the key is already set up for you here.")], exitCode: 0 };
  if (sub === "info") return { stdout: ["Query credits available: 100", "Scan credits available: 100"], stderr: [], exitCode: 0 };
  if (sub === "scan" || sub === "alert" || sub === "download") {
    return fail(info(`sim: shodan ${sub} isn't simulated. shodan host and shodan search read what Shodan already holds.`).text, 1, "info");
  }

  if (sub === "host") {
    const target = rest.find((a) => !a.startsWith("-"));
    if (!target) return fail("Error: Missing argument 'IP'.", 2);
    if (!/^\d{1,3}(\.\d{1,3}){3}$/.test(target)) {
      return fail(["Error: Invalid IP", info(`sim: shodan host takes an address. Find it with dig +short ${target}`).text], 1);
    }
    const r = records(world).find((x) => x.ip === target);
    if (!r) return fail("Error: No information available for that IP.", 1);
    ctx.events.push({ type: "index", host: r.host.name });
    const vulns = r.host.indexed?.vulns ?? [];
    const label = (k: string) => `${k}:`.padEnd(25, " ");
    const out = [
      r.ip,
      `${label("Hostnames")}${r.host.name}`,
      `${label("Organization")}${r.org}`,
      ...(r.host.indexed?.os ? [`${label("Operating System")}${r.host.indexed.os}`] : []),
      `${label("Updated")}${r.lastSeen}T04:${String(r.ip.length * 3).padStart(2, "0")}:17.318204`,
      `${label("Number of open ports")}${r.ports.length}`,
      ...(vulns.length ? [`${label("Vulnerabilities")}${vulns.join("\t")}`] : []),
      "",
      "Ports:",
      ...r.ports.map((p) => {
        const line = `${String(p.port).padStart(6, " ")}/tcp ${product(r.host, p)}`;
        return p.port === 443 && r.host.http?.scheme === "https" ? `${line}\n\t|-- SSL Versions: TLSv1.2, TLSv1.3` : line;
      }).flatMap((l) => l.split("\n")),
    ];
    return { stdout: out, stderr: [], exitCode: 0 };
  }

  if (sub === "search" || sub === "count") {
    let fields = ["ip_str", "port", "hostnames", "data"];
    let limit = 100;
    const q: string[] = [];
    for (let i = 0; i < rest.length; i++) {
      const a = rest[i];
      if (a === "--fields") fields = (rest[++i] ?? "").split(",").map((f) => f.trim()).filter(Boolean);
      else if (a === "--limit") limit = Number(rest[++i]) || 100;
      else if (a === "--separator" || a === "--color" || a === "--no-color") {
        if (a === "--separator") i++;
      } else q.push(a);
    }
    const query = parseQuery(q);
    if ("error" in query) return fail(query.error, 1, query.error.startsWith("sim:") ? "info" : "err");
    const rows: { r: Record; port: WorldPort }[] = [];
    for (const r of records(world)) {
      for (const port of r.ports) if (matches(world, r, port, query.filters, query.words)) rows.push({ r, port });
    }
    if (sub === "count") return { stdout: [String(rows.length)], stderr: [], exitCode: 0 };
    const shown = rows.slice(0, limit);
    const value = (row: { r: Record; port: WorldPort }, f: string) =>
      f === "ip_str" ? row.r.ip
      : f === "port" ? String(row.port.port)
      : f === "hostnames" ? row.r.host.name
      : f === "org" ? row.r.org
      : f === "product" ? product(row.r.host, row.port)
      : f === "data" ? banner(row.r.host, row.port)
      : f === "timestamp" ? row.r.lastSeen
      : "";
    const out = shown.map((row) => fields.map((f) => value(row, f)).join("\t"));
    const found = [...new Set(shown.map((row) => row.r.host.name).filter((n) => isUnderRoot(world, n)))];
    if (found.length) ctx.events.push({ type: "discover", hosts: found, via: "search" });
    const stderr = rows.length === 0 && !query.filters.some(([k, v]) => k === "hostname" && isUnderRoot(world, v))
      ? [info(`sim: Shodan here only knows ${scopeText(world)} and its address space.`)]
      : [];
    return { stdout: out, stderr, exitCode: 0 };
  }
  return fail(`Error: No such command '${sub}'.`, 2);
};
