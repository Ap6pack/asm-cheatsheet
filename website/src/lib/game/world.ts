import type { GameWorld, WorldHost, WorldDns } from "./types";

/**
 * Lookups over a world that several simulated tools share: name
 * normalisation, DNS resolution and the passive-discovery views.
 */

/** "HTTPS://Staging-API.example./path" → "staging-api.example" */
export function normaliseHostInput(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/^[a-z]+:\/\//, "")
    .replace(/[/?#].*$/, "")
    .replace(/:\d+$/, "")
    .replace(/\.+$/, "");
}

/** Every domain in the simulation, the organisation's own and others': the root domain first. */
export function roots(world: GameWorld): string[] {
  return [world.rootDomain, ...(world.otherRoots ?? []).map((r) => r.domain)];
}

/** The owned domain `name` sits under, if any. */
export function rootFor(world: GameWorld, name: string): string | undefined {
  return roots(world).find((r) => name === r || name.endsWith(`.${r}`));
}

/**
 * Who else holds the domain `name` sits under, when it isn't the
 * organisation's (a reseller's or an impostor's domain).
 */
export function registeredTo(world: GameWorld, name: string): string | undefined {
  const root = rootFor(world, name);
  const r = world.otherRoots?.find((o) => o.domain === root);
  return r?.registeredTo ?? (r?.lapsed ? "no one (its registration has lapsed)" : undefined);
}

/** The organisation doesn't run this host: a vendor does, or the domain is someone else's. */
export function notOurs(world: GameWorld, host: WorldHost): string | undefined {
  return host.vendor ?? registeredTo(world, host.name);
}

/** The domain's registration has lapsed: anyone could register it. */
export function isLapsed(world: GameWorld, domain: string): boolean {
  return !!world.otherRoots?.find((r) => r.domain === domain)?.lapsed;
}

/** Apex records for one of the organisation's domains. */
export function apexFor(world: GameWorld, root: string): WorldDns {
  return root === world.rootDomain ? world.apex : world.otherRoots?.find((r) => r.domain === root)?.apex ?? {};
}

/** "a.example" or "a.example and b.example", for the simulation's notes. */
export function scopeText(world: GameWorld): string {
  return roots(world).join(" and ");
}

/**
 * In scope: under an owned root domain, or one of the organisation's own
 * cloud storage buckets.
 */
export function isUnderRoot(world: GameWorld, name: string): boolean {
  return rootFor(world, name) !== undefined || !!findHost(world, name)?.cloud;
}

const BUCKET_SUFFIX: Record<string, string> = {
  aws: ".s3.amazonaws.com",
  azure: ".blob.core.windows.net",
  gcp: ".storage.googleapis.com",
};

/** The endpoint suffix each provider's buckets sit under. */
export function bucketSuffix(provider: string): string {
  return BUCKET_SUFFIX[provider];
}

/** "acme-logs.s3.amazonaws.com" → "s3:acme-logs", for map labels. Null for anything else. */
export function bucketLabel(name: string): string | null {
  const m = /^(.+)\.(s3\.amazonaws\.com|blob\.core\.windows\.net|storage\.googleapis\.com)$/.exec(name);
  if (!m) return null;
  return `${m[2].startsWith("s3") ? "s3" : m[2].startsWith("blob") ? "azure" : "gcs"}:${m[1]}`;
}

export function findHost(world: GameWorld, name: string): WorldHost | undefined {
  const wanted = normaliseHostInput(name);
  return world.hosts.find((h) => h.name === wanted);
}

/** The host whose own or CNAME-target address is `ip`. */
export function findHostByIp(world: GameWorld, ip: string): WorldHost | undefined {
  return world.hosts.find(
    (h) => h.dns.a?.includes(ip) || h.dns.targetA?.includes(ip)
  );
}

export interface Resolution {
  /** The name does not exist. */
  nxdomain: boolean;
  /** The answer came from wildcard DNS: no host by this name really exists. */
  wildcard?: boolean;
  /** Delegated to nameservers that no longer hold the zone: resolvers answer SERVFAIL. */
  servfail?: boolean;
  cname?: string;
  /** Final addresses, after following any CNAME. */
  addresses: string[];
}

export function resolve(world: GameWorld, name: string): Resolution {
  const host = findHost(world, name);
  if (!host) {
    const fqdn = normaliseHostInput(name);
    const wild = world.apex.wildcard;
    if (wild && fqdn.endsWith(`.${world.rootDomain}`)) {
      return { nxdomain: false, wildcard: true, addresses: wild.a };
    }
    return { nxdomain: true, addresses: [] };
  }
  if (host.dns.nxdomain) return { nxdomain: true, addresses: [] };
  if (host.delegation?.dangling) return { nxdomain: false, servfail: true, addresses: [] };
  if (host.dns.cname) {
    return {
      nxdomain: false,
      cname: host.dns.cname,
      addresses: host.dns.targetA ?? [],
    };
  }
  return { nxdomain: false, addresses: host.dns.a ?? [] };
}

/** TLS versions a host offers: TLS 1.2 and 1.3 unless the world says otherwise. */
export function tlsProtocols(host: WorldHost): string[] {
  return host.tlsProtocols ?? ["TLS 1.2", "TLS 1.3"];
}

/** TLS 1.0, 1.1 and every SSL version are deprecated (RFC 8996, RFC 7568). */
export const DEPRECATED_PROTOCOLS = ["SSLv2", "SSLv3", "TLS 1", "TLS 1.1"];

/**
 * Every record in an owned zone, as a zone transfer (AXFR) returns it:
 * `[name, ttl, type, value]`. Delegated names appear as NS records.
 */
export function zoneRecords(world: GameWorld, root: string): [string, number, string, string][] {
  const apex = apexFor(world, root);
  const out: [string, number, string, string][] = [];
  out.push([root, 900, "SOA", `${apex.ns?.[0] ?? `ns1.${root}`}. hostmaster.${root}. 2027011101 7200 900 1209600 900`]);
  apex.ns?.forEach((v) => out.push([root, 86400, "NS", `${v}.`]));
  apex.a?.forEach((v) => out.push([root, 300, "A", v]));
  apex.mx?.forEach((v) => out.push([root, 3600, "MX", `${v}.`]));
  apex.txt?.forEach((v) => out.push([root, 3600, "TXT", `"${v}"`]));
  if (apex.dmarc) out.push([`_dmarc.${root}`, 3600, "TXT", `"${apex.dmarc}"`]);
  for (const h of world.hosts) {
    if (rootFor(world, h.name) !== root || h.dns.nxdomain) continue;
    if (h.delegation) h.delegation.ns.forEach((ns) => out.push([h.name, 86400, "NS", `${ns}.`]));
    else if (h.dns.cname) out.push([h.name, 300, "CNAME", `${h.dns.cname}.`]);
    else h.dns.a?.forEach((ip) => out.push([h.name, 300, "A", ip]));
    h.dns.txt?.forEach((v) => out.push([h.name, 300, "TXT", `"${v}"`]));
  }
  return out;
}

/** Self-signed certificates never reach certificate-transparency logs. */
export function inCtLogs(host: WorldHost): boolean {
  return (host.certificates ?? []).some((c) => !c.selfSigned);
}

/** Names passive sources know about: CT logs plus passive DNS datasets. */
export function passiveSubdomains(world: GameWorld, root = world.rootDomain): string[] {
  return world.hosts
    .filter((h) => rootFor(world, h.name) === root && !h.ctOnly && (h.passiveDns || inCtLogs(h)))
    .map((h) => h.name);
}

/** Small, stable hash for deterministic "random" detail (ids, timings). */
export function stableHash(input: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** A stable number in [min, max] for `seed`. */
export function stableBetween(seed: string, min: number, max: number): number {
  return min + (stableHash(seed) % (max - min + 1));
}

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

const pad2 = (n: number) => String(n).padStart(2, "0");

/** "Mon Dec  7 08:52:31 UTC 2026", as `date` prints it. */
export function formatDateCommand(d: Date): string {
  return `${DAYS[d.getUTCDay()]} ${MONTHS[d.getUTCMonth()]} ${String(
    d.getUTCDate()
  ).padStart(2, " ")} ${pad2(d.getUTCHours())}:${pad2(
    d.getUTCMinutes()
  )}:${pad2(d.getUTCSeconds())} UTC ${d.getUTCFullYear()}`;
}

/** "Mon Dec 07 08:52:31 UTC 2026", as dig's WHEN line prints it. */
export function formatDigWhen(d: Date): string {
  return `${DAYS[d.getUTCDay()]} ${MONTHS[d.getUTCMonth()]} ${pad2(
    d.getUTCDate()
  )} ${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}:${pad2(
    d.getUTCSeconds()
  )} UTC ${d.getUTCFullYear()}`;
}

/** "2026-12-07 08:58 UTC", as nmap's Starting line prints it. */
export function formatNmapStart(d: Date): string {
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(
    d.getUTCDate()
  )} ${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())} UTC`;
}

/** "Dec  7 08:47", as `ls -l` prints a recent modification time. */
export function formatLsTime(d: Date): string {
  return `${MONTHS[d.getUTCMonth()]} ${String(d.getUTCDate()).padStart(
    2,
    " "
  )} ${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}`;
}

// ---- Address ranges ----

function ipToInt(ip: string): number {
  return ip.split(".").reduce((n, part) => n * 256 + Number(part), 0);
}

export function intToIp(n: number): string {
  return [24, 16, 8, 0].map((shift) => Math.floor(n / 2 ** shift) % 256).join(".");
}

/** First address and size of a CIDR, or null if it isn't one. */
export function parseCidr(cidr: string): { start: number; size: number } | null {
  const m = /^(\d{1,3}(?:\.\d{1,3}){3})\/(\d{1,2})$/.exec(cidr.trim());
  if (!m) return null;
  const bits = Number(m[2]);
  if (bits < 16 || bits > 32) return null;
  const size = 2 ** (32 - bits);
  return { start: Math.floor(ipToInt(m[1]) / size) * size, size };
}

export function inCidr(ip: string, cidr: string): boolean {
  const range = parseCidr(cidr);
  if (!range || !/^\d{1,3}(\.\d{1,3}){3}$/.test(ip)) return false;
  const n = ipToInt(ip);
  return n >= range.start && n < range.start + range.size;
}

/** The reverse (PTR) name for an address: only hosts in the organisation's own netblocks answer. */
export function ptrLookup(world: GameWorld, ip: string): string | null {
  if (!(world.netblocks ?? []).some((b) => inCidr(ip, b.cidr))) return null;
  return world.hosts.find((h) => !h.dns.nxdomain && h.dns.a?.includes(ip))?.name ?? null;
}

// ---- Timeline ----

const views = new WeakMap<GameWorld, Map<number, GameWorld>>();

/**
 * The world as it stands on `day`: hosts that don't exist yet or are gone
 * are left out, and each host's changes up to that day are applied. Day 0,
 * or a world with no timeline, is the world itself.
 */
export function dayView(world: GameWorld, day: number): GameWorld {
  if (!world.days && day === 0) return world;
  const byDay = views.get(world) ?? new Map<number, GameWorld>();
  views.set(world, byDay);
  const cached = byDay.get(day);
  if (cached) return cached;
  const hosts = world.hosts
    .filter((h) => (h.since ?? 0) <= day && (h.until === undefined || day < h.until))
    .map((h) => {
      const changes = (h.timeline ?? []).filter((c) => c.day <= day).sort((a, b) => a.day - b.day);
      if (changes.length === 0) return h;
      const next: WorldHost = { ...h };
      for (const { day: _day, ...fields } of changes) Object.assign(next, fields);
      return next;
    });
  const view = { ...world, hosts };
  byDay.set(day, view);
  return view;
}
