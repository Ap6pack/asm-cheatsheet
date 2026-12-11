/**
 * Types for Shadow Hunt, the site's attack surface game.
 *
 * A **world** is a fictional organisation's internet-facing estate: its DNS,
 * certificates, web services and open ports. The simulated tools in
 * `src/lib/game/tools/` read a world to produce realistic output, so every
 * mode of the game (investigations, duels) shares one source of truth.
 *
 * Worlds and cases are authored as JSON in `content/game/` and validated by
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

// ---- Investigations ("cases") ----

/** How a question checks the learner's answer. */
export type CaseAnswer =
  /** Any of `accept`, compared after normalisation. */
  | { type: "text"; accept: string[] }
  /** A whole number; the first number in the answer is compared. */
  | { type: "number"; value: number }
  /** Every item, in any order, and nothing else. */
  | { type: "set"; items: string[] }
  /** One option; `correct` is zero-based. */
  | { type: "choice"; options: string[]; correct: number };

export interface CaseQuestion {
  id: string;
  prompt: string;
  points: number;
  answer: CaseAnswer;
  /** Shown on request; using it halves the points. */
  hint: string;
  /**
   * A terminal command that surfaces the answer. Shown with the hint, and
   * run by the content tests to prove the world still supports the answer.
   */
  command?: string;
  /** Shown once answered: why it matters, in terms a learner can reuse. */
  explanation: string;
}

export interface CaseChapter {
  id: string;
  title: string;
  /** Markdown narration shown when the chapter opens. */
  story: string;
  questions: CaseQuestion[];
}

export interface GameCase {
  /** Matches the filename in content/game/cases/ and the URL. */
  slug: string;
  number: number;
  title: string;
  subtitle: string;
  difficulty: GameDifficulty;
  estimatedMinutes: number;
  /** Id of the world the case is set in. */
  world: string;
  fictional: true;
  disclaimer: string;
  /** Markdown: the hook and the learner's role. */
  briefing: string;
  chapters: CaseChapter[];
  /** Markdown shown after the last answer: a cliffhanger into what's next. */
  epilogue?: string;
  lessons: string[];
  /** On-site pages to read next. Internal paths only. */
  learnMore: { label: string; href: string }[];
}
