import { readFileLines } from "./shell/fs";
import type { GameEvent, ShellState } from "./shell/types";
import type { DiscoveryRoute, GameLevel, GameWorld, LevelCall, LevelObjective } from "./types";
import { findHost, registeredTo } from "./world";
import { cronCommand } from "./tools/automation";

/**
 * The rules of a level, kept apart from React so they can be unit tested:
 * what the map shows, which objectives are met, calls, XP, stars and the
 * race against the attacker. Everything here is plain data in, plain data out.
 */

export interface LevelRun {
  /** Hosts on the map, in the order they appeared. */
  revealed: string[];
  /** Hosts each discovery route found. */
  passive: string[];
  ct: string[];
  ptr: string[];
  crawled: string[];
  leaked: string[];
  /** Found in certificate names (tlsx) and in web archives (gau). */
  tlsNames: string[];
  archived: string[];
  /** Found by cloud_enum (buckets), uncover (search engines) and cloudlist (cloud inventory). */
  clouds: string[];
  searched: string[];
  inventoried: string[];
  bruted: string[];
  /** Found by a zone transfer, and by theHarvester. */
  axfr: string[];
  harvested: string[];
  /** Hosts found in a mobile app's code by apkleaks. */
  apps: string[];
  /** "owner/name" → zizmor audits reported in that repository's workflows. */
  audits: Record<string, string[]>;
  /** API server host → what kubectl read from it ([] when only forbidden answers came back). */
  clusters: Record<string, string[]>;
  /** Registry host → image refs crane read the config of ([] when it only listed or was refused). */
  images: Record<string, string[]>;
  /** Host → subjects of the tokens it hands out that jwt decoded. */
  jwts: Record<string, string[]>;
  /** Packages npm view looked up. */
  packages: string[];
  /** "name TYPE" for each DNS query dig or dnsrecon made. */
  records: string[];
  /** Day of the world's timeline the shell is on. */
  day: number;
  /** Each batch of alerts notify sent, in order. */
  alerts: string[][];
  /** host → certificate issues tlsx found (empty when the certificate is fine). */
  tls: Record<string, string[]>;
  /** host → trufflehog detectors reported in repositories it serves. */
  secrets: Record<string, string[]>;
  /** "host detector" for each secret trufflehog verified. */
  verified: string[];
  /** host → nuclei template ids reported on it. */
  vulns: Record<string, string[]>;
  /** "host path" for every non-root path curl fetched. */
  fetched: string[];
  /** A lookup came back from wildcard DNS. */
  wildcard: boolean;
  probed: string[];
  resolved: string[];
  scanned: string[];
  /** Hosts whose shodan record the learner looked at. */
  indexed: string[];
  /** Domains whose registration record the learner looked at. */
  whois: string[];
  read: string[];
  pipelines: number;
  scopeBlocks: string[];
  /** host → the call made and how many commands had run when it was made. */
  calls: Record<string, { verdict: "finding" | "fine"; at: number; day: number }>;
  eggs: string[];
  commandCount: number;
  /** Objectives already rewarded, so XP is paid once. */
  completed: string[];
  /** Base rewards before difficulty and completion bonuses. */
  xpByKind: Partial<Record<RewardKind, number>>;
  xp: number;
}

export type RewardKind = "asset" | "shadow" | "objective" | "call" | "combo" | "egg" | "penalty" | "wrong";

export interface Reward {
  kind: RewardKind;
  label: string;
  xp: number;
  host?: string;
}

export const XP = {
  asset: 5,
  shadow: 10,
  combo: 20,
  egg: 5,
  starBonus: 25,
} as const;

export function newRun(level: GameLevel): LevelRun {
  return {
    revealed: [...(level.startWith ?? [])],
    passive: [],
    ct: [],
    ptr: [],
    crawled: [],
    leaked: [],
    tlsNames: [],
    archived: [],
    clouds: [],
    searched: [],
    inventoried: [],
    bruted: [],
    axfr: [],
    harvested: [],
    apps: [],
    audits: {},
    clusters: {},
    images: {},
    jwts: {},
    packages: [],
    records: [],
    day: level.startDay ?? 0,
    alerts: [],
    tls: {},
    secrets: {},
    verified: [],
    vulns: {},
    fetched: [],
    wildcard: false,
    probed: [],
    resolved: [],
    scanned: [],
    indexed: [],
    whois: [],
    read: [],
    pipelines: 0,
    scopeBlocks: [],
    calls: {},
    eggs: [],
    commandCount: 0,
    completed: [],
    xpByKind: {},
    xp: 0,
  };
}

/** Hostnames in the client's own asset register (first CSV column). */
export function registeredHosts(world: GameWorld): string[] {
  const csv = world.files["asset-register.csv"] ?? "";
  return csv
    .split("\n")
    .slice(1)
    .map((l) => l.split(",")[0].trim())
    .filter(Boolean);
}

export function isShadow(world: GameWorld, host: string): boolean {
  return !registeredHosts(world).includes(host) && !registeredTo(world, host);
}

/** Where each discovery route records the hosts it found. */
const ROUTES: Record<DiscoveryRoute, (run: LevelRun) => string[]> = {
  cloud: (r) => r.clouds,
  search: (r) => r.searched,
  inventory: (r) => r.inventoried,
  brute: (r) => r.bruted,
  axfr: (r) => r.axfr,
  harvest: (r) => r.harvested,
  app: (r) => r.apps,
  tls: (r) => r.tlsNames,
  archive: (r) => r.archived,
  passive: (r) => r.passive,
  ct: (r) => r.ct,
  ptr: (r) => r.ptr,
  crawl: (r) => r.crawled,
  leak: (r) => r.leaked,
};

const addUnique = (list: string[], items: string[]) => {
  for (const i of items) if (!list.includes(i)) list.push(i);
};

function cloneRun(run: LevelRun): LevelRun {
  return {
    ...run,
    revealed: [...run.revealed],
    passive: [...run.passive],
    ct: [...run.ct],
    ptr: [...run.ptr],
    crawled: [...run.crawled],
    leaked: [...run.leaked],
    tlsNames: [...run.tlsNames],
    archived: [...run.archived],
    clouds: [...run.clouds],
    searched: [...run.searched],
    inventoried: [...run.inventoried],
    bruted: [...run.bruted],
    axfr: [...run.axfr],
    harvested: [...run.harvested],
    apps: [...run.apps],
    audits: Object.fromEntries(Object.entries(run.audits).map(([k, v]) => [k, [...v]])),
    clusters: Object.fromEntries(Object.entries(run.clusters).map(([k, v]) => [k, [...v]])),
    images: Object.fromEntries(Object.entries(run.images).map(([k, v]) => [k, [...v]])),
    jwts: Object.fromEntries(Object.entries(run.jwts).map(([k, v]) => [k, [...v]])),
    packages: [...run.packages],
    records: [...run.records],
    alerts: run.alerts.map((a) => [...a]),
    tls: Object.fromEntries(Object.entries(run.tls).map(([k, v]) => [k, [...v]])),
    secrets: Object.fromEntries(Object.entries(run.secrets).map(([k, v]) => [k, [...v]])),
    verified: [...run.verified],
    vulns: Object.fromEntries(Object.entries(run.vulns).map(([k, v]) => [k, [...v]])),
    fetched: [...run.fetched],
    probed: [...run.probed],
    resolved: [...run.resolved],
    scanned: [...run.scanned],
    indexed: [...run.indexed],
    whois: [...run.whois],
    read: [...run.read],
    scopeBlocks: [...run.scopeBlocks],
    calls: { ...run.calls },
    eggs: [...run.eggs],
    completed: [...run.completed],
  };
}

/**
 * Fold one command line's events into the run. Returns the new run and the
 * rewards to celebrate, objectives included.
 */
export function applyEvents(
  world: GameWorld,
  level: GameLevel,
  prev: LevelRun,
  events: GameEvent[],
  shell: ShellState
): { run: LevelRun; rewards: Reward[] } {
  const run = cloneRun(prev);
  run.commandCount = shell.commandCount;
  run.day = shell.day;
  const rewards: Reward[] = [];

  const reveal = (hosts: string[]) => {
    for (const host of hosts) {
      if (run.revealed.includes(host) || !findHost(world, host)) continue;
      run.revealed.push(host);
      rewards.push({ kind: "asset", label: "New asset", xp: XP.asset, host });
      if (isShadow(world, host)) {
        rewards.push({ kind: "shadow", label: "Shadow asset!", xp: XP.shadow, host });
      }
    }
  };

  for (const e of events) {
    switch (e.type) {
      case "read":
        addUnique(run.read, [e.file]);
        break;
      case "discover":
        reveal(e.hosts);
        addUnique(ROUTES[e.via](run), e.hosts);
        break;
      case "probe":
        reveal([e.host]);
        addUnique(run.probed, [e.host]);
        break;
      case "resolve":
        reveal([e.host]);
        addUnique(run.resolved, [e.host]);
        break;
      case "scan":
        reveal([e.host]);
        addUnique(run.scanned, [e.host]);
        break;
      case "index":
        reveal([e.host]);
        addUnique(run.indexed, [e.host]);
        break;
      case "whois":
        addUnique(run.whois, [e.domain]);
        break;
      case "vuln":
        reveal([e.host]);
        run.vulns[e.host] = [...new Set([...(run.vulns[e.host] ?? []), e.id])];
        break;
      case "fetch":
        addUnique(run.fetched, [`${e.host} ${e.path}`]);
        break;
      case "wildcard":
        run.wildcard = true;
        break;
      case "record":
        addUnique(run.records, [`${e.name} ${e.rtype}`]);
        break;
      case "tls":
        reveal([e.host]);
        run.tls[e.host] = [...new Set([...(run.tls[e.host] ?? []), ...e.issues])];
        break;
      case "secret":
        reveal([e.host]);
        run.secrets[e.host] = [...new Set([...(run.secrets[e.host] ?? []), e.detector])];
        if (e.verified) addUnique(run.verified, [`${e.host} ${e.detector}`]);
        break;
      case "audit":
        run.audits[e.repo] = [...new Set([...(run.audits[e.repo] ?? []), ...e.audits])];
        break;
      case "package":
        addUnique(run.packages, [e.name]);
        break;
      case "cluster":
        reveal([e.host]);
        run.clusters[e.host] = [...new Set([...(run.clusters[e.host] ?? []), ...(e.resource ? [e.resource] : [])])];
        break;
      case "image":
        reveal([e.host]);
        run.images[e.host] = [...new Set([...(run.images[e.host] ?? []), ...(e.ref ? [e.ref] : [])])];
        break;
      case "jwt":
        reveal([e.host]);
        run.jwts[e.host] = [...new Set([...(run.jwts[e.host] ?? []), e.sub])];
        break;
      case "notify":
        run.alerts.push([...e.lines]);
        break;
      case "scope-block":
        run.scopeBlocks.push(e.host);
        rewards.push({ kind: "penalty", label: "Scope violation!", xp: 0, host: e.host });
        break;
      case "pipeline":
        if (run.pipelines === 0) rewards.push({ kind: "combo", label: "Pipeline combo!", xp: XP.combo });
        run.pipelines += 1;
        break;
      case "easter-egg":
        if (!run.eggs.includes(e.id)) {
          run.eggs.push(e.id);
          if (e.id !== "rtfm" && e.id !== "exit") rewards.push({ kind: "egg", label: "Easter egg!", xp: XP.egg });
        }
        break;
    }
  }

  rewards.push(...collectObjectives(level, run, shell));
  creditRewards(run, rewards);
  return { run, rewards };
}

function creditRewards(run: LevelRun, rewards: Reward[]) {
  const totals = { ...run.xpByKind };
  for (const { kind, xp } of rewards) {
    if (!xp) continue;
    totals[kind] = (totals[kind] ?? 0) + xp;
    run.xp += xp;
  }
  run.xpByKind = totals;
}

function collectObjectives(level: GameLevel, run: LevelRun, shell: ShellState | null): Reward[] {
  const rewards: Reward[] = [];
  for (const o of level.objectives) {
    if (run.completed.includes(o.id)) continue;
    if (!objectiveMet(level, o, run, shell)) continue;
    run.completed.push(o.id);
    rewards.push({ kind: "objective", label: o.text, xp: o.xp });
  }
  return rewards;
}

const hasAll = (have: string[], want: string[]) => want.every((w) => have.includes(w));

export function objectiveMet(
  level: GameLevel,
  objective: LevelObjective,
  run: LevelRun,
  shell: ShellState | null
): boolean {
  const g = objective.goal;
  switch (g.type) {
    case "read":
      return run.read.includes(g.file);
    case "discover":
      return hasAll(g.via ? ROUTES[g.via](run) : run.revealed, g.hosts);
    case "probe":
      return hasAll(run.probed, g.hosts);
    case "resolve":
      return hasAll(run.resolved, g.hosts);
    case "scan":
      return run.scanned.includes(g.host);
    case "index":
      return hasAll(run.indexed, g.hosts);
    case "whois":
      return hasAll(run.whois, g.domains);
    case "audit":
      return run.audits[g.repo] !== undefined && (!g.audit || run.audits[g.repo].includes(g.audit));
    case "package":
      return hasAll(run.packages, g.names);
    case "cluster":
      return run.clusters[g.host] !== undefined && (!g.resource || run.clusters[g.host].includes(g.resource));
    case "image":
      return Object.values(run.images).some((refs) => refs.includes(g.ref));
    case "jwt":
      return run.jwts[g.host] !== undefined && (!g.sub || run.jwts[g.host].includes(g.sub));
    case "pipeline":
      return run.pipelines > 0;
    case "vuln":
      return (run.vulns[g.host] ?? []).includes(g.id);
    case "fetch":
      return run.fetched.includes(`${g.host} ${g.path}`);
    case "wildcard":
      return run.wildcard;
    case "secret":
      return (run.secrets[g.host] ?? []).includes(g.detector);
    case "tls":
      return g.issue ? (run.tls[g.host] ?? []).includes(g.issue) : run.tls[g.host] !== undefined;
    case "file": {
      if (!shell) return false;
      const read = readFileLines(shell, g.name);
      if ("error" in read) return false;
      const lines = read.lines.map((l) => l.trim());
      const positions = g.contains.map((c) => lines.indexOf(c));
      return (
        hasAll(lines, g.contains) &&
        (!g.ordered || positions.every((p, i) => i === 0 || p > positions[i - 1])) &&
        (g.mentions ?? []).every((m) => lines.some((l) => l.includes(m))) &&
        !(g.excludes ?? []).some((x) => lines.some((l) => l.includes(x))) &&
        !(g.excludeLines ?? []).some((x) => lines.includes(x))
      );
    }
    case "alert":
      return run.alerts.some(
        (batch) => g.contains.every((x) => batch.some((l) => l.includes(x))) && !(g.excludes ?? []).some((x) => batch.some((l) => l.includes(x)))
      );
    case "record":
      return g.names.every((n) => run.records.includes(`${n.toLowerCase()} ${g.rtype.toUpperCase()}`));
    case "day":
      return run.day >= g.day;
    case "cron":
      return !!shell && shell.crontab.some((l) => /\.sh\b/.test(cronCommand(l) ?? ""));
    case "calls":
      return (level.calls ?? []).every((c) => run.calls[c.host] !== undefined);
  }
}

/** Whether the evidence a call needs is on the map yet. */
export function callAvailable(call: LevelCall, run: LevelRun): boolean {
  switch (call.after) {
    case "discover":
      return run.revealed.includes(call.host);
    case "probe":
      return run.probed.includes(call.host);
    case "resolve":
      return run.resolved.includes(call.host);
    case "scan":
      return run.scanned.includes(call.host);
    case "vuln":
      return run.vulns[call.host] !== undefined;
    case "fetch":
      return run.fetched.some((f) => f.startsWith(`${call.host} `));
    case "secret":
      return run.secrets[call.host] !== undefined;
    case "tls":
      return run.tls[call.host] !== undefined;
    case "index":
      return run.indexed.includes(call.host);
    case "whois":
      return run.whois.some((d) => call.host === d || call.host.endsWith(`.${d}`));
    case "cluster":
      return run.clusters[call.host] !== undefined;
    case "image":
      return run.images[call.host] !== undefined;
    case "jwt":
      return run.jwts[call.host] !== undefined;
  }
}

export function makeCall(
  level: GameLevel,
  prev: LevelRun,
  host: string,
  verdict: "finding" | "fine",
  shell: ShellState | null = null
): { run: LevelRun; correct: boolean; call: LevelCall; rewards: Reward[] } | null {
  const call = level.calls?.find((c) => c.host === host);
  if (!call || prev.calls[host] || !callAvailable(call, prev)) return null;
  const run = cloneRun(prev);
  run.calls[host] = { verdict, at: run.commandCount, day: run.day };
  const correct = verdict === call.verdict;
  const rewards: Reward[] = [
    correct
      ? { kind: "call", label: verdict === "finding" ? "Finding reported!" : "Good call!", xp: call.xp, host }
      : { kind: "wrong", label: "Wrong call", xp: 0, host },
  ];
  rewards.push(...collectObjectives(level, run, shell));
  creditRewards(run, rewards);
  return { run, correct, call, rewards };
}

// ---- Race ----

export interface RaceState {
  /** Steps the attacker has completed. */
  done: number;
  total: number;
  /** The host the attacker exploited before you reported it. */
  breached: string | null;
  /** The next move: after `at` commands, or on `day`. */
  next: { at?: number; day?: number; text: string } | null;
}

export function raceState(level: GameLevel, run: LevelRun): RaceState | null {
  if (!level.race) return null;
  const steps = level.race.steps;
  let done = 0;
  let breached: string | null = null;
  for (const step of steps) {
    // A step lands after `at` commands, or when the clock reaches its `day`.
    const landed = step.day !== undefined ? run.day >= step.day : run.commandCount >= (step.at ?? 0);
    if (!landed) break;
    done++;
    if (step.exploits) {
      const call = run.calls[step.exploits];
      const stopped = call && call.verdict === "finding" && (step.day !== undefined ? call.day < step.day : call.at < (step.at ?? 0));
      if (!stopped) {
        breached = step.exploits;
        break;
      }
    }
  }
  const next = steps[done];
  return { done, total: steps.length, breached, next: breached || !next ? null : { at: next.at, day: next.day, text: next.text } };
}

// ---- Outcome ----

export interface LevelStatus {
  complete: boolean;
  lost: boolean;
  objectivesDone: number;
  wrongCalls: number;
  stars: 0 | 1 | 2 | 3;
  /** Maximum still available while playing. */
  availableStars: number;
  /** Each star's condition, for the results screen. */
  starChecks: { label: string; met: boolean }[];
}

export function levelStatus(level: GameLevel, run: LevelRun): LevelStatus {
  const race = raceState(level, run);
  const lost = race?.breached != null;
  const objectivesDone = level.objectives.filter((o) => run.completed.includes(o.id)).length;
  const callsMade = (level.calls ?? []).every((c) => run.calls[c.host]);
  const complete = !lost && objectivesDone === level.objectives.length && callsMade;
  const wrongCalls = (level.calls ?? []).filter(
    (c) => run.calls[c.host] && run.calls[c.host].verdict !== c.verdict
  ).length;
  const clean = run.scopeBlocks.length === 0 && wrongCalls === 0;
  const efficient = wrongCalls === 0 && run.commandCount <= level.par;
  const starChecks = [
    { label: "Complete every objective and make all required decisions", met: complete },
    { label: "No scope violations or wrong calls", met: complete && clean },
    { label: `Finish in ${level.par} commands or fewer with no wrong calls`, met: complete && efficient },
  ];
  const availableStars = lost ? 0 : 1 + Number(clean) + Number(efficient);
  const stars = starChecks.filter((check) => check.met).length as LevelStatus["stars"];
  return { complete, lost, objectivesDone, wrongCalls, stars, availableStars, starChecks };
}

// ---- Ranks ----

export const RANKS = [
  { xp: 0, title: "Intern" },
  { xp: 150, title: "Junior Analyst" },
  { xp: 400, title: "Analyst" },
  { xp: 750, title: "Senior Analyst" },
  { xp: 1150, title: "Recon Lead" },
  { xp: 1600, title: "Shadow Hunter" },
  { xp: 2300, title: "Threat Hunter" },
  { xp: 3000, title: "Surface Commander" },
  { xp: 3700, title: "ASM Architect" },
  { xp: 4500, title: "Principal Hunter" },
  { xp: 5200, title: "Head of Exposure" },
  { xp: 5900, title: "M&A Recon Lead" },
  { xp: 6600, title: "Exposure Director" },
  { xp: 7300, title: "Cloud Recon Lead" },
  { xp: 8000, title: "Automation Lead" },
  { xp: 8700, title: "Continuous Monitoring Lead" },
  { xp: 9400, title: "Chief Exposure Officer" },
  { xp: 10100, title: "DNS Warden" },
  { xp: 10800, title: "Perimeter Strategist" },
  { xp: 11500, title: "Head of Triage" },
  { xp: 12200, title: "Risk Commander" },
  { xp: 12900, title: "Brand Protector" },
  { xp: 13600, title: "Pivot Master" },
  { xp: 14300, title: "Third-Party Auditor" },
  { xp: 15000, title: "Supply Chain Sentinel" },
  { xp: 15700, title: "API Hunter" },
  { xp: 16400, title: "Mobile Surface Lead" },
  { xp: 17100, title: "Pipeline Guardian" },
  { xp: 17800, title: "Supply Chain Lead" },
  { xp: 18500, title: "Cluster Warden" },
  { xp: 19200, title: "Container Surface Lead" },
  { xp: 19900, title: "Identity Hunter" },
  { xp: 20600, title: "Access Surface Lead" },
  { xp: 21300, title: "Attack Surface Legend" },
] as const;

export function rankFor(xp: number) {
  let index = 0;
  RANKS.forEach((r, i) => {
    if (xp >= r.xp) index = i;
  });
  const next = RANKS[index + 1];
  return {
    index,
    title: RANKS[index].title,
    next: next ?? null,
    /** 0–1 progress to the next rank. */
    progress: next ? (xp - RANKS[index].xp) / (next.xp - RANKS[index].xp) : 1,
  };
}
