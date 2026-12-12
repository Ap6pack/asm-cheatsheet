/**
 * Types for Shadow Hunt, the site's attack surface game.
 *
 * A **world** is a fictional organisation's internet-facing estate: its DNS,
 * certificates, web services and open ports. The simulated tools in
 * `src/lib/game/tools/` read a world to produce realistic output, so every
 * level shares one source of truth.
 *
 * Worlds and levels are authored as JSON in `content/game/` and validated by
 * `src/lib/content/game.ts`.
 */

export type GameDifficulty = "beginner" | "intermediate" | "advanced";

/** One certificate as certificate-transparency logs record it. */
export interface WorldCertificate {
  /** ISO date the certificate became valid (crt.sh `not_before`). */
  issued: string;
  /** Issuer distinguished name, e.g. "C=US, O=Let's Encrypt, CN=R11". */
  issuer: string;
  /** Names on the certificate. Defaults to the host's own name. */
  names?: string[];
  /** Validity in days. Defaults to 90. */
  days?: number;
}

export interface WorldDns {
  /** IPv4 addresses. Use documentation ranges (RFC 5737). */
  a?: string[];
  /** Alias target. The world resolves it to `targetA` when set. */
  cname?: string;
  /** Addresses the CNAME target resolves to. */
  targetA?: string[];
  /** The name no longer exists: dig answers NXDOMAIN. */
  nxdomain?: boolean;
  mx?: string[];
  txt?: string[];
  ns?: string[];
}

export interface WorldHttp {
  scheme: "https" | "http";
  status: number;
  title: string;
  /** Technologies as httpx's -tech-detect reports them, e.g. "Flask:2.0.1". */
  tech?: string[];
  /** Value of the Server header. */
  server?: string;
  /** Response body for `curl`. A minimal page is generated when omitted. */
  body?: string;
}

export interface WorldPort {
  port: number;
  /** Service name nmap prints without -sV, e.g. "https". */
  service: string;
  /** Service name nmap prints with -sV, when it differs, e.g. "ssl/http". */
  serviceV?: string;
  /** Version string nmap prints with -sV. */
  version?: string;
}

export interface WorldHost {
  /** Fully qualified name, under the world's root domain. */
  name: string;
  /** Passive DNS datasets know this name (so subfinder finds it). */
  passiveDns?: boolean;
  /** Certificates issued for this name (crt.sh, and subfinder via CT). */
  certificates?: WorldCertificate[];
  dns: WorldDns;
  http?: WorldHttp;
  ports?: WorldPort[];
  /**
   * The third party that runs this host, such as "Zendesk". Active scans of
   * it would probe the vendor's infrastructure, so the scope guard stops them.
   */
  vendor?: string;
  /**
   * Certificate issued so recently that subfinder's passive datasets haven't
   * picked it up: only a live crt.sh query shows the name.
   */
  ctOnly?: boolean;
}

export interface GameWorld {
  /** Matches the filename in content/game/worlds/. */
  id: string;
  name: string;
  tagline: string;
  /** Root domain. Must use a reserved TLD such as .example (RFC 2606). */
  rootDomain: string;
  fictional: true;
  /** In-world date and time the terminal's clock starts at (ISO 8601, UTC). */
  clock: string;
  /** Files in the analyst's home directory, keyed by name. */
  files: Record<string, string>;
  /** DNS records for the root domain itself (MX, TXT, NS). */
  apex: WorldDns;
  hosts: WorldHost[];
}

// ---- Levels ----

/** What an objective waits for. Checked against the events commands emit. */
export type ObjectiveGoal =
  /** `cat` the named file. */
  | { type: "read"; file: string }
  /** Every listed host appears on the map (via subfinder or crt.sh). */
  | { type: "discover"; hosts: string[]; via?: "passive" | "ct" }
  /** httpx (or curl) has probed every listed host. */
  | { type: "probe"; hosts: string[] }
  /** dig or dnsx has resolved every listed host. */
  | { type: "resolve"; hosts: string[] }
  /** nmap has scanned the host. */
  | { type: "scan"; host: string }
  /** Any pipe that chains two ASM tools. */
  | { type: "pipeline" }
  /** A file the learner saved holds every listed line. */
  | { type: "file"; name: string; contains: string[] }
  /** Every call in the level's `calls` list has been made. */
  | { type: "calls" };

export interface LevelObjective {
  id: string;
  text: string;
  xp: number;
  goal: ObjectiveGoal;
  /** Shown on request. */
  hint: string;
  /** A command that would satisfy it, for the hint's "type it for me". */
  command?: string;
}

/**
 * A host the learner must judge: "Report finding" or "It's fine". The
 * button appears once the evidence (`after`) is on the map.
 */
export interface LevelCall {
  host: string;
  verdict: "finding" | "fine";
  /** What must have happened to the host before it can be judged. */
  after: "discover" | "probe" | "resolve" | "scan";
  /** Shown after the call, right or wrong. */
  why: string;
  xp: number;
}

/** One move of the rival in a race level. */
export interface AttackerStep {
  /** The attacker's move lands after this many of the learner's commands. */
  at: number;
  /** What the attacker is doing, as the ticker shows it. */
  text: string;
  /** The host this move exploits. If it's not reported by then, you lose. */
  exploits?: string;
}

export interface GameLevel {
  /** Matches the filename in content/game/levels/ and the URL. */
  slug: string;
  number: number;
  title: string;
  tagline: string;
  world: string;
  /** Markdown: the hook. */
  briefing: string;
  /** ASM tools available in this level. */
  tools: string[];
  /** Tools this level adds to the collection. */
  unlocks?: string[];
  /** Extra read-only files in the home directory, such as an earlier level's output. */
  files?: Record<string, string>;
  /** Commands at or under this count earn the third star. */
  par: number;
  objectives: LevelObjective[];
  calls?: LevelCall[];
  race?: { steps: AttackerStep[] };
  /** Hosts already on the map when the level starts. */
  startWith?: string[];
  /**
   * Commands that complete the level, run by the content tests to prove it
   * stays winnable. Calls are made by the tests from `calls`.
   */
  solution: string[];
  /** Markdown shown on completion: what you just learned. */
  debrief: string;
  learnMore: { label: string; href: string }[];
}
