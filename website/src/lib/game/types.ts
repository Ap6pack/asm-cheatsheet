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
  /** Subject organisation (O=), as tlsx -so prints it. */
  org?: string;
  /** Signed by its own key rather than a CA. */
  selfSigned?: boolean;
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
  /** Apex only: the DMARC policy published at `_dmarc.<domain>` (a TXT record). */
  dmarc?: string;
  /**
   * Apex only: wildcard DNS. Every name under the root that isn't a real host
   * resolves to these addresses and, if `http` is set, serves this page.
   */
  wildcard?: { a: string[]; http?: WorldHttp };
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
  /**
   * The service listens on this port instead of 80/443, as many AI and admin
   * tools do (Ollama: 11434). httpx finds it only with -ports; curl needs host:port.
   */
  port?: number;
  /**
   * The server answers every path with this same page and status, as many
   * single-page apps and API gateways do. curl and ffuf get it for any path
   * not in `paths`, so a fuzzer sees every word "exist".
   */
  catchAll?: boolean;
  /**
   * MurmurHash3 of the site's /favicon.ico, as httpx -favicon prints it and
   * Shodan indexes it (http.favicon.hash). Sites that share an icon usually
   * share an owner, or someone copying them.
   */
  favicon?: number;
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
  /** What nuclei reports for this host, beyond the generic info templates. */
  findings?: WorldFinding[];
  /** Paths curl can fetch besides "/", e.g. "/.git/config". `location` is the Location header of a redirect. */
  paths?: Record<string, { status: number; body: string; contentType?: string; location?: string }>;
  /**
   * The CNAME points at an unclaimed resource on this service (e.g. "GitHub
   * Pages", "Heroku"): subzy reports it vulnerable to takeover.
   */
  takeover?: string;
  /** URLs the page links to or loads. katana follows them. */
  links?: string[];
  /** URLs that appear only inside the page's JavaScript: katana lists them with -jc. */
  jsLinks?: string[];
  /**
   * JavaScript files the page loads (its <script src>), as subjs lists them.
   * A relative `src` is on the host itself. `integrity` is the page's
   * Subresource Integrity hash for the file, when it pins one.
   */
  scripts?: WorldScript[];
  /**
   * A cloud storage bucket or container rather than a host under the root
   * domain. Its name is the provider's endpoint, such as
   * `acme-backups.s3.amazonaws.com`. cloud_enum finds it by keyword.
   */
  cloud?: WorldBucket;
  /** The host first exists on this day of the world's timeline (day 0 is the start). */
  since?: number;
  /** The host is gone (its DNS record deleted) from this day on. */
  until?: number;
  /**
   * Changes that land on a given day, such as a page that starts listing a
   * directory. Each replaces the named fields from its day on.
   */
  timeline?: WorldHostChange[];
  /** A nameserver that answers zone transfers (AXFR) for anyone: dnsrecon -t axfr dumps the whole zone. */
  axfr?: boolean;
  /**
   * An internal name published in public DNS (address in RFC 1918 space).
   * Only a zone transfer or a direct lookup shows it; nothing can reach it.
   */
  internal?: boolean;
  /**
   * The name is delegated to other nameservers (NS records). With
   * `dangling`, the zone there was deleted: lookups fail with SERVFAIL, and
   * anyone who recreates the zone at that provider may answer for the name.
   */
  delegation?: { ns: string[]; provider: string; dangling: boolean };
  /** TLS protocol versions the server offers, as testssl.sh tests them. Default TLS 1.2 and 1.3. */
  tlsProtocols?: TlsProtocol[];
  /** Search engines index this host's pages, so theHarvester finds it. */
  searchIndexed?: boolean;
  /**
   * What an internet-wide scanner (Shodan) recorded the last time it looked.
   * Without it, shodan reports the host's current ports. The snapshot can be
   * stale: `ports` here replaces the live ones, and `vulns` are CVEs matched
   * from version strings, not tested.
   */
  indexed?: { lastSeen: string; ports?: WorldPort[]; vulns?: string[]; os?: string };
}

export type TlsProtocol = "SSLv2" | "SSLv3" | "TLS 1" | "TLS 1.1" | "TLS 1.2" | "TLS 1.3";

/** One domain's registration record. */
export interface WorldWhois {
  registrar: string;
  /** ISO date the domain was registered. */
  created: string;
  /** ISO date the record last changed (a transfer, a new registrant). */
  updated?: string;
  /** ISO date the registration runs out. */
  expires: string;
  /** Registrant organisation, or "REDACTED FOR PRIVACY". */
  registrant: string;
  /** Two-letter country code, or "REDACTED FOR PRIVACY". */
  country: string;
  /** Name servers. Defaults to the domain's apex NS records. */
  ns?: string[];
}

/** An Android app package, and what apkleaks finds inside it. */
export interface WorldApp {
  /** The APK's name in the home directory, e.g. "acme-4.2.apk". */
  file: string;
  /** Android package name, e.g. "com.acme.app". */
  package: string;
  version: string;
  /** URLs compiled into the app (apkleaks' LinkFinder). */
  urls: string[];
  /** IP addresses compiled into the app. */
  ips?: string[];
  /** Hard-coded secrets, as `NAME = "value"`. Values must contain "EXAMPLE". */
  secrets?: { name: string; value: string }[];
}

/** A published e-mail address, as theHarvester finds it. */
export interface WorldPerson {
  email: string;
  /** The search engine that indexed it, such as "duckduckgo" or "bing". */
  source: string;
}

/** One <script src> on a page. */
export interface WorldScript {
  src: string;
  /** The integrity attribute, e.g. "sha384-…": the browser refuses the file if it changes. */
  integrity?: string;
}

export interface WorldHostChange {
  day: number;
  scripts?: WorldScript[];
  http?: WorldHttp;
  ports?: WorldPort[];
  findings?: WorldFinding[];
  paths?: WorldHost["paths"];
}

export interface WorldBucket {
  provider: "aws" | "azure" | "gcp";
  /** "public": anyone can list it. "private": it exists but answers 403. */
  access: "public" | "private";
  /** Azure: the container inside the storage account that is open. */
  container?: string;
  /** Object keys anyone can list, when public. */
  files?: string[];
}

/** One cloud account's assets, as cloudlist lists them through the provider's API. */
export interface WorldCloudAccount {
  provider: "aws" | "azure" | "gcp";
  /** Account or project label, as provider-config.yaml names it. */
  id: string;
  /** DNS names the account holds (Route 53 records, load balancers…). */
  hosts: string[];
  /** Public addresses the account holds right now. */
  ips: string[];
}

/** A credential committed to a public repository, as trufflehog reports it. */
export interface WorldSecret {
  /** trufflehog's detector name, e.g. "AWS", "OpenAI", "URI". */
  detector: string;
  /** The secret as committed. Must contain "EXAMPLE" so it can never be real. */
  raw: string;
  /** trufflehog confirmed it works. */
  verified: boolean;
  file: string;
  line: number;
  commit: string;
  email: string;
  /** "2026-11-02 14:03:11 +0000" */
  timestamp: string;
  /** A host the secret points at (a URI detector's URL): scanning reveals it. */
  reveals?: string;
}

export interface WorldRepo {
  /** Clone URL, e.g. https://git.example.example/org/repo.git */
  url: string;
  /** The world host that serves the repository. */
  host: string;
  secrets: WorldSecret[];
  /** GitHub Actions workflows in .github/workflows/, as zizmor audits them. */
  workflows?: WorldWorkflow[];
}

/** zizmor audits the simulation knows, named as zizmor names them. */
export type ZizmorAudit =
  | "dangerous-triggers"
  | "template-injection"
  | "known-vulnerable-actions"
  | "excessive-permissions"
  | "artipacked";

export interface WorldWorkflowFinding {
  audit: ZizmorAudit;
  severity: "informational" | "low" | "medium" | "high";
  confidence: "low" | "medium" | "high";
  /** Line of the workflow file the finding points at, and that line's text. */
  line: number;
  code: string;
  /** zizmor's annotation under the line. */
  note: string;
}

export interface WorldWorkflow {
  /** File name under .github/workflows/, e.g. "pr-preview.yml". */
  file: string;
  findings: WorldWorkflowFinding[];
}

/** A Kubernetes API server, as kubectl sees it without credentials. */
export interface WorldCluster {
  /** The world host the API server answers on. */
  host: string;
  /** Usually 6443. */
  port: number;
  /** Server version, e.g. "v1.29.4". /version is public on every cluster. */
  version: string;
  /**
   * What an unauthenticated request may do. "forbidden": nothing beyond
   * /version, as by default. "admin": system:anonymous is bound to
   * cluster-admin, so anyone can read everything.
   */
  anonymous: "forbidden" | "admin";
  namespaces: string[];
  pods: { name: string; namespace: string; image: string; status: string }[];
  /** `data` values are stored plain here; kubectl prints them base64-encoded. Each must contain "EXAMPLE". */
  secrets: { name: string; namespace: string; type?: string; data: Record<string, string> }[];
}

/** A container registry (Docker Registry v2 API), as crane sees it. */
export interface WorldRegistry {
  host: string;
  /** Anyone may list and pull, without logging in. */
  anonymous: boolean;
  images: {
    repo: string;
    tag: string;
    /** "2027-06-30T08:12:44Z" */
    created: string;
    /** "KEY=value" as in the image config. Values that look like credentials must contain "EXAMPLE". */
    env: string[];
    cmd: string[];
    user?: string;
  }[];
}

/**
 * A JSON Web Token a host hands out (in a page, a script or an API
 * response), for jwt. `token` must appear in the host's body or one of its
 * paths, its signature segment must contain "EXAMPLE", and its claims must
 * include `sub`.
 */
export interface WorldToken {
  host: string;
  token: string;
}

/** A package on the public npm registry, as `npm view` shows it. */
export interface WorldPackage {
  name: string;
  version: string;
  description: string;
  /** "name <email>" */
  maintainer: string;
  /** "2027-05-21" */
  published: string;
}

/** An address range a CDN, cloud or WAF provider runs, as cdncheck knows it. */
export interface WorldProvider {
  cidr: string;
  name: string;
  type: "cdn" | "cloud" | "waf";
}

/**
 * How a host was found: subfinder (passive), crt.sh (ct), reverse DNS (ptr),
 * katana (crawl), trufflehog (leak), tlsx SANs (tls), gau (archive),
 * cloud_enum (cloud), uncover (search), cloudlist (inventory), bbot's
 * dnsbrute module (brute), a zone transfer (axfr), theHarvester (harvest) or
 * the URLs apkleaks pulled out of a mobile app (app).
 */
export type DiscoveryRoute = "passive" | "ct" | "ptr" | "crawl" | "leak" | "tls" | "archive" | "cloud" | "search" | "inventory" | "brute" | "axfr" | "harvest" | "app";

/** Certificate problems tlsx reports, and testssl.sh's deprecated protocols (TLS 1.0/1.1, SSL). */
export type TlsIssue = "expired" | "self-signed" | "mismatched" | "deprecated";

export type Severity = "info" | "low" | "medium" | "high" | "critical";

export interface WorldFinding {
  /** The nuclei template id, e.g. "CVE-2023-22527" or "git-config". */
  id: string;
  severity: Severity;
  /** Path the template matched at. Omit for the host's root. */
  path?: string;
  tags: string[];
}

/** An address range the organisation owns, as asnmap reports it. */
export interface WorldNetblock {
  /** A documentation ASN (RFC 5398: AS64496–AS64511). */
  asn: string;
  org: string;
  /** A CIDR inside the RFC 5737 ranges. */
  cidr: string;
}

export interface GameWorld {
  /** Matches the filename in content/game/worlds/. */
  id: string;
  /** Campaign order: World 1, World 2… */
  order: number;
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
  /**
   * Other domains the organisation owns, such as an acquired company's. Hosts
   * may sit under any of them; each has its own apex records.
   */
  otherRoots?: {
    domain: string;
    apex: WorldDns;
    /**
     * The domain belongs to someone else, such as a reseller or an impostor
     * copying the organisation. Its hosts are in the simulation so passive
     * tools can see them, but the scope guard stops active scans.
     */
    registeredTo?: string;
    /**
     * Nobody holds the domain any more: its registration lapsed. whois finds
     * no record, its names don't resolve, and anyone could register it.
     */
    lapsed?: boolean;
  }[];
  /** Registration records, as whois prints them, keyed by registered domain. */
  whois?: Record<string, WorldWhois>;
  /** Address ranges the organisation owns. Hosts in them answer reverse (PTR) lookups. */
  netblocks?: WorldNetblock[];
  /** URLs web archives (Wayback Machine, Common Crawl…) hold for the organisation's domains, as gau lists them. */
  archive?: string[];
  /** Public repositories trufflehog can scan. */
  repos?: WorldRepo[];
  /** CDN, cloud and WAF ranges cdncheck recognises. */
  providers?: WorldProvider[];
  /**
   * How many days the world's timeline runs. With it, `sleep 1d` moves the
   * clock forward a day, hosts appear and change, and cron jobs run.
   */
  days?: number;
  /** The organisation's cloud accounts, readable by cloudlist with the audit role in provider-config.yaml. */
  cloudAccounts?: WorldCloudAccount[];
  /** Mobile apps the analyst has a copy of (APK files in the home directory), for apkleaks. */
  apps?: WorldApp[];
  /** Kubernetes API servers, for kubectl. */
  clusters?: WorldCluster[];
  /** Container registries, for crane. */
  registries?: WorldRegistry[];
  /** JSON Web Tokens the hosts hand out, for jwt decode. */
  tokens?: WorldToken[];
  /** Packages on the public npm registry, for `npm view`. Anything else is a 404. */
  packages?: WorldPackage[];
  /** Extra environment variables in the analyst's shell, such as GH_HOST for zizmor. */
  env?: Record<string, string>;
  /** E-mail addresses published on the web, for theHarvester. */
  people?: WorldPerson[];
  hosts: WorldHost[];
}

// ---- Levels ----

/** What an objective waits for. Checked against the events commands emit. */
export type ObjectiveGoal =
  /** `cat` the named file. */
  | { type: "read"; file: string }
  /** Every listed host is on the map. `via` restricts how it was found. */
  | { type: "discover"; hosts: string[]; via?: DiscoveryRoute }
  /** httpx (or curl) has probed every listed host. */
  | { type: "probe"; hosts: string[] }
  /** dig or dnsx has resolved every listed host. */
  | { type: "resolve"; hosts: string[] }
  /** nmap has scanned the host. */
  | { type: "scan"; host: string }
  /** Any pipe that chains two ASM tools. */
  | { type: "pipeline" }
  /** nuclei has reported template `id` on `host`. */
  | { type: "vuln"; host: string; id: string }
  /** curl has fetched `path` from `host`. */
  | { type: "fetch"; host: string; path: string }
  /** A lookup of a name that doesn't exist came back from wildcard DNS. */
  | { type: "wildcard" }
  /** tlsx has checked `host`'s certificate, and found `issue` if one is given. */
  | { type: "tls"; host: string; issue?: TlsIssue }
  /** trufflehog reported a `detector` secret in a repository `host` serves. */
  | { type: "secret"; host: string; detector: string }
  /**
   * A file the learner saved holds every line in `contains`, no line
   * contains any string in `excludes`, and no line is exactly one of `excludeLines`.
   */
  | {
      type: "file";
      name: string;
      contains: string[];
      excludes?: string[];
      excludeLines?: string[];
      /** Each string appears somewhere in the file. */
      mentions?: string[];
      /** The `contains` lines appear in this order (a ranking). */
      ordered?: boolean;
    }
  /** whois has shown the registration record of every one of `domains`. */
  | { type: "whois"; domains: string[] }
  /** shodan has shown its record for every one of `hosts`. */
  | { type: "index"; hosts: string[] }
  /** dig or dnsrecon has queried every one of `names` for `rtype` records (e.g. TXT). */
  | { type: "record"; rtype: string; names: string[] }
  /**
   * notify has sent one batch of alerts that, together, mention every string
   * in `contains` and none in `excludes`.
   */
  | { type: "alert"; contains: string[]; excludes?: string[] }
  /** The world's clock has reached `day`. */
  | { type: "day"; day: number }
  /** A cron job is installed that runs a script. */
  | { type: "cron" }
  /** zizmor has audited every workflow in the repository `repo` ("owner/name"), and reported `audit` if one is given. */
  | { type: "audit"; repo: string; audit?: ZizmorAudit }
  /**
   * kubectl has queried the API server on `host`, and read `resource` if one
   * is given: "version", "namespaces", "pods", "secrets", or
   * "secret/<namespace>/<name>" for one secret.
   */
  | { type: "cluster"; host: string; resource?: string }
  /** crane has read the config of image `ref` ("registry/repo:tag"). */
  | { type: "image"; ref: string }
  /** jwt has decoded a token handed out by `host`, with subject `sub` if one is given. */
  | { type: "jwt"; host: string; sub?: string }
  /** `npm view` has looked up every one of `names` on the public registry. */
  | { type: "package"; names: string[] }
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
  after: "discover" | "probe" | "resolve" | "scan" | "vuln" | "fetch" | "secret" | "tls" | "index" | "whois" | "cluster" | "image" | "jwt";
  /** Shown after the call, right or wrong. */
  why: string;
  xp: number;
}

/** One move of the rival in a race level. */
export interface AttackerStep {
  /** The attacker's move lands after this many of the learner's commands. */
  at?: number;
  /** Or: the move lands when the world's clock reaches this day. */
  day?: number;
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
  /** The day of the world's timeline the level starts on. Default 0. */
  startDay?: number;
  /** Extra files in the home directory, such as an earlier level's output. Read-only unless listed in `writable`. */
  files?: Record<string, string>;
  /** Names in `files` the learner may change (for example, an inventory `anew` appends to). */
  writable?: string[];
  /** The efficiency star requires this many commands or fewer and no wrong calls. */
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
