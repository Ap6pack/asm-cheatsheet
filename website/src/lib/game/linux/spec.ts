import { createShellState } from "../shell";
import { crtshEntries } from "../tools/discovery";
import { TOOL_CATALOG } from "../tools/catalog";
import type { GameLevel, GameWorld, WorldHost, WorldPort } from "../types";
import { apexFor, passiveSubdomains, resolve, roots } from "../world";

/**
 * The level as the Real Linux machine needs it. The agent inside the machine
 * (vm/agent/spec.go) reads this and serves the DNS, web pages and banners the
 * real tools then talk to. Keep the two in step.
 */
export interface MachineSpec {
  roots: string[];
  hosts: {
    name: string;
    nx: boolean;
    cname?: string;
    addrs: string[];
    vendor?: string;
    ports: { port: number; service: string; tls: boolean; version?: string }[];
    http?: { status: number; title: string; server?: string; tech?: string[]; body?: string };
    paths?: WorldHost["paths"];
  }[];
  apex: Record<string, { a?: string[]; mx?: string[]; txt?: string[]; ns?: string[]; dmarc?: string }>;
  passive: Record<string, string[]>;
  ct: ReturnType<typeof crtshEntries>;
  files: Record<string, string>;
  readOnly: string[];
  help: string;
  target: string;
}

/** ASM tools the image has. Levels that need any other can't use it. */
export const MACHINE_TOOLS = ["subfinder", "httpx", "dig", "dnsx", "nmap", "curl", "jq"];

/** Worlds that have been played through on the machine from start to finish. */
const MACHINE_WORLDS = ["bramblebean"];

export function supportsLinux(world: GameWorld, level: GameLevel): boolean {
  return MACHINE_WORLDS.includes(world.id) && level.tools.every((t) => MACHINE_TOOLS.includes(t));
}

function openPorts(host: WorldHost): MachineSpec["hosts"][number]["ports"] {
  const listed: WorldPort[] = host.ports ?? [];
  const web = host.http;
  // Hosts nobody scans don't list ports, but their web server still has to answer.
  const webPort = web && (web.port ?? (web.scheme === "https" ? 443 : 80));
  const all = webPort && !listed.some((p) => p.port === webPort) ? [...listed, { port: webPort, service: web.scheme }] : listed;
  return all.map((p) => ({
    port: p.port,
    service: p.service,
    tls: p.service.startsWith("https") || !!p.serviceV?.startsWith("ssl") || (p.port === webPort && web?.scheme === "https"),
    version: p.version,
  }));
}

function helpText(): string {
  const has = TOOL_CATALOG.filter((t) => MACHINE_TOOLS.includes(t.name));
  return [
    "This is a real Linux machine. Recon tools:",
    ...has.map((t) => `  ${t.name.padEnd(10)} ${t.summary}`),
    "",
    "Everything else is a normal shell: ls, grep, awk, vi, loops, scripts.",
    "Each tool explains itself: try subfinder -h",
    "The internet here is simulated. Nothing you run can leave this machine.",
    "",
  ].join("\n");
}

export function machineSpec(world: GameWorld, level: GameLevel): MachineSpec {
  const shell = createShellState(world, level.tools, level.files, level.writable, level.startDay);
  return {
    roots: roots(world),
    hosts: world.hosts.map((h) => {
      const r = resolve(world, h.name);
      return {
        name: h.name,
        nx: r.nxdomain,
        cname: r.cname,
        addrs: r.addresses,
        vendor: h.vendor,
        ports: r.nxdomain ? [] : openPorts(h),
        http: h.http && { status: h.http.status, title: h.http.title, server: h.http.server, tech: h.http.tech, body: h.http.body },
        paths: h.paths,
      };
    }),
    apex: Object.fromEntries(
      roots(world).map((r) => {
        const { a, mx, txt, ns, dmarc } = apexFor(world, r);
        return [r, { a, mx, txt, ns, dmarc }];
      })
    ),
    passive: Object.fromEntries(roots(world).map((r) => [r, passiveSubdomains(world, r)])),
    ct: crtshEntries(world, "%"),
    files: shell.files,
    readOnly: shell.seedFiles,
    help: helpText(),
    target: world.rootDomain,
  };
}
