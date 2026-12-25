"use client";

import * as React from "react";
import { Flag, ThumbsUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils/cn";
import { callAvailable, isShadow, type LevelRun } from "@/lib/game/level";
import type { GameLevel, GameWorld, LevelCall } from "@/lib/game/types";
import { DEPRECATED_PROTOCOLS, findHost, isLapsed, registeredTo, resolve, rootFor, tlsProtocols } from "@/lib/game/world";

const SEVERITY_CLASS: Record<string, string> = {
  critical: "bg-red-600 text-white",
  high: "bg-orange-500 text-slate-950",
  medium: "bg-amber-400 text-slate-950",
  low: "bg-sky-400 text-slate-950",
  info: "bg-slate-500/30",
};

// Typed by the call's "after" values, so a new kind of evidence can't be left without wording.
const AFTER_TEXT: Record<LevelCall["after"], string> = {
  discover: "found it",
  probe: "probed it",
  resolve: "looked up its DNS",
  scan: "scanned it",
  vuln: "scanned it for vulnerabilities",
  tls: "checked its certificate or TLS versions",
  index: "looked it up in Shodan",
  whois: "checked who registered its domain",
  fetch: "fetched the file the scanner flagged",
  secret: "scanned the repositories it serves",
  cluster: "asked its Kubernetes API what you can see",
  image: "asked its registry what it serves",
  jwt: "decoded a token it hands out",
};

/** What a web server's status code means, for players new to them. */
function statusMeaning(status: number): string {
  if (status === 401) return "asks for a login";
  if (status === 403) return "refuses access";
  if (status === 404) return "page not found";
  if (status >= 500) return "server error";
  if (status >= 300 && status < 400) return "sends you to another page";
  return status < 300 ? "opens for anyone" : "refuses the request";
}

interface HostPanelProps {
  world: GameWorld;
  level: GameLevel;
  run: LevelRun;
  host: string | null;
  tools: string[];
  onType: (command: string) => void;
  onCall: (host: string, verdict: "finding" | "fine") => void;
  disabled: boolean;
  /** The player clicked a host that no command has found yet. */
  dark?: boolean;
  /** Guided play: explain status codes, and leave out the buttons that type a command. */
  guided?: boolean;
}

/**
 * What you know about the selected host: only what your commands have
 * shown so far. Buttons type the next command for you, and once the
 * evidence is in, you make the call.
 */
export function HostPanel({ world, level, run, host, tools, onType, onCall, disabled, dark, guided }: HostPanelProps) {
  const headingId = React.useId();
  if (!host) {
    return (
      <section
        role="status"
        className={cn(
          "rounded-lg border border-dashed p-3 text-sm",
          dark ? "border-amber-500 bg-amber-500/10" : "border-[var(--border)] text-[var(--muted-foreground)]"
        )}
      >
        {dark || run.revealed.length === 0
          ? "Each ? on the map is a host you haven't found yet. Complete your objectives to light them up, then click one to see what you know about it."
          : "Click a host on the map to see what you know about it."}
      </section>
    );
  }
  const h = findHost(world, host)!;
  const probed = run.probed.includes(host);
  const resolved = run.resolved.includes(host);
  const scanned = run.scanned.includes(host);
  const vulns = run.vulns[host] ?? [];
  const fetched = run.fetched.filter((f) => f.startsWith(`${host} `)).map((f) => f.slice(host.length + 1));
  const secrets = run.secrets[host] ?? [];
  const tlsIssues = run.tls[host];
  const takeovers = vulns.filter((id) => id.startsWith("takeover:"));
  const nucleiIds = vulns.filter((id) => !id.startsWith("takeover:"));
  const severityOf = (id: string) => h.findings?.find((f) => f.id === id)?.severity ?? "info";
  const dns = resolve(world, host);
  const call = level.calls?.find((c) => c.host === host);
  const made = run.calls[host];
  const ready = call && !made && callAvailable(call, run);
  const root = rootFor(world, host);
  const registration = root ? world.whois?.[root] : undefined;
  const checkedWhois = !!root && run.whois.includes(root);
  const someoneElses = registeredTo(world, host);
  const lapsed = !!root && isLapsed(world, root);
  const cluster = world.clusters?.find((c) => c.host === host);
  const registry = world.registries?.find((r) => r.host === host);
  // Scripts the page loads from other domains, once the page has been fetched.
  const thirdPartyScripts = probed
    ? [...new Set((h.scripts ?? []).filter((sc) => !sc.src.startsWith("/")).map((sc) => sc.src.replace(/^https?:\/\/([^/]+).*$/, "$1")))]
    : [];

  const actions = [
    { tool: "httpx", label: "Probe with httpx", cmd: `httpx -u ${host} -sc -title -td${h.http?.port && resolved ? ` -ports ${h.http.port}` : ""}`, done: probed },
    { tool: "dig", label: "Look up DNS", cmd: `dig ${host}`, done: resolved },
    ...(h.dns.a?.[0] && !h.internal && !h.vendor
      ? [{ tool: "shodan", label: "Look up in Shodan", cmd: `shodan host ${h.dns.a[0]}`, done: run.indexed.includes(host) }]
      : []),
    ...(registration || lapsed ? [{ tool: "whois", label: "Check who registered it", cmd: `whois ${root}`, done: checkedWhois }] : []),
    { tool: "nmap", label: "Scan ports", cmd: `nmap -sV ${host}`, done: scanned },
    { tool: "nuclei", label: "Scan with nuclei", cmd: `nuclei -u ${host} -s critical,high,medium`, done: nucleiIds.length > 0 },
    { tool: "tlsx", label: "Check certificate", cmd: `tlsx -u ${host} -san -expired -self-signed -mismatched`, done: tlsIssues !== undefined },
    ...(h.http?.scheme === "https" && !h.vendor
      ? [{ tool: "testssl.sh", label: "Test TLS versions", cmd: `testssl.sh -p ${host}`, done: tlsIssues !== undefined }]
      : []),
    { tool: "subzy", label: "Check for takeover", cmd: `subzy run --target ${host}`, done: takeovers.length > 0 },
    { tool: "naabu", label: "Scan ports", cmd: `naabu -host ${host} -ec`, done: scanned },
    ...(h.http && !h.http.port && !h.vendor
      ? [{ tool: "ffuf", label: "Fuzz paths", cmd: `ffuf -u ${h.http.scheme}://${host}/FUZZ -w common.txt -ac`, done: fetched.length > 0 }]
      : []),
  ]
    .filter((a) => tools.includes(a.tool))
    .filter((a) => !(a.tool === "naabu" && tools.includes("nmap")));

  return (
    <section aria-labelledby={headingId} className="rounded-lg border border-[var(--border)] bg-[var(--background-card)] p-3 text-sm">
      <h2 id={headingId} className="break-all font-mono text-sm font-semibold">
        {host}
      </h2>
      <div className="mt-1 flex flex-wrap gap-1 text-[11px]">
        {someoneElses ? (
          checkedWhois ? (
            <span className="rounded bg-rose-500/15 px-1.5 py-0.5 text-rose-600 dark:text-rose-400">Someone else&apos;s domain: not in scope</span>
          ) : (
            <span className="rounded bg-slate-500/15 px-1.5 py-0.5 text-[var(--muted-foreground)]">Owner unconfirmed: check whois</span>
          )
        ) : isShadow(world, host) ? (
          <span className="rounded bg-purple-500/15 px-1.5 py-0.5 text-purple-500">Shadow asset: not on the register</span>
        ) : (
          <span className="rounded bg-cyan-500/15 px-1.5 py-0.5 text-cyan-600 dark:text-cyan-300">On the register</span>
        )}
        {resolved && h.vendor && <span className="rounded bg-violet-500/15 px-1.5 py-0.5 text-violet-500">Run by {h.vendor}</span>}
        {h.internal && <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-amber-600 dark:text-amber-400">Internal name in public DNS</span>}
      </div>

      <dl className="mt-2 space-y-1 text-xs">
        {h.cloud && (
          <div>
            <dt className="inline text-[var(--muted-foreground)]">Cloud storage: </dt>
            <dd className="inline">
              {h.cloud.access === "public" ? (
                <span className="text-rose-600 dark:text-rose-400">anyone can list it</span>
              ) : (
                "exists, but access is denied"
              )}
              {h.cloud.access === "public" && (h.cloud.files?.length ?? 0) > 0 && (
                <span className="block break-all font-mono text-[11px] text-[var(--muted-foreground)]">{h.cloud.files!.slice(0, 4).join(", ")}</span>
              )}
            </dd>
          </div>
        )}
        {resolved && (
          <div>
            <dt className="inline text-[var(--muted-foreground)]">DNS: </dt>
            <dd className="inline break-all font-mono">
              {dns.nxdomain ? "NXDOMAIN (doesn't resolve)" : dns.servfail ? "SERVFAIL (the delegated zone doesn't answer)" : dns.cname ? `CNAME ${dns.cname}` : dns.addresses.join(", ")}
            </dd>
          </div>
        )}
        {checkedWhois && lapsed && (
          <div>
            <dt className="inline text-[var(--muted-foreground)]">Registered to: </dt>
            <dd className="inline text-rose-600 dark:text-rose-400">nobody: the registration has lapsed, so anyone can buy it</dd>
          </div>
        )}
        {cluster && run.clusters[host] !== undefined && (
          <div>
            <dt className="inline text-[var(--muted-foreground)]">Kubernetes API: </dt>
            <dd className={cn("inline", cluster.anonymous === "admin" && "text-rose-600 dark:text-rose-400")}>
              {cluster.anonymous === "admin" ? "answers anonymous requests, with full access" : "refuses anonymous requests"}{" "}
              <span className="whitespace-nowrap">(version {cluster.version})</span>
            </dd>
          </div>
        )}
        {registry && run.images[host] !== undefined && (
          <div>
            <dt className="inline text-[var(--muted-foreground)]">Registry: </dt>
            <dd className={cn("inline", registry.anonymous && "text-rose-600 dark:text-rose-400")}>
              {registry.anonymous ? "anyone can list and pull its images" : "asks for credentials"}
            </dd>
          </div>
        )}
        {run.jwts[host] !== undefined && (
          <div>
            <dt className="inline text-[var(--muted-foreground)]">Hands out tokens for: </dt>
            <dd className="inline font-mono text-[11px]">{run.jwts[host].join(", ")}</dd>
          </div>
        )}
        {run.apps.includes(host) && (
          <div>
            <dt className="inline text-[var(--muted-foreground)]">Found in: </dt>
            <dd className="inline">a mobile app&rsquo;s code, so the app talks to it even if no web page links to it</dd>
          </div>
        )}
        {thirdPartyScripts.length > 0 && (
          <div>
            <dt className="inline text-[var(--muted-foreground)]">Loads scripts from: </dt>
            <dd className="inline font-mono text-[11px]">
              {thirdPartyScripts.map((d, i) => (
                <span key={d}>
                  <span className="whitespace-nowrap">{d}{i < thirdPartyScripts.length - 1 ? "," : ""}</span>{" "}
                </span>
              ))}
            </dd>
          </div>
        )}
        {checkedWhois && registration && (
          <div>
            <dt className="inline text-[var(--muted-foreground)]">Registered to: </dt>
            <dd className="inline">
              {registration.registrant}, <span className="whitespace-nowrap">registered {registration.created.slice(0, 10)}</span>
            </dd>
          </div>
        )}
        {run.indexed.includes(host) && (
          <div>
            <dt className="inline text-[var(--muted-foreground)]">Shodan: </dt>
            <dd className="inline">
              seen {h.indexed?.lastSeen ?? "recently"}
              {h.indexed?.os ? `, ${h.indexed.os}` : ""}
              {(h.indexed?.ports ?? h.ports ?? []).length > 0 && (
                <span className="font-mono"> · ports {(h.indexed?.ports ?? h.ports ?? []).map((p) => p.port).join(", ")}</span>
              )}
              {(h.indexed?.vulns?.length ?? 0) > 0 && (
                <span className="block font-mono text-[11px] text-amber-600 dark:text-amber-400">
                  {h.indexed!.vulns!.join(", ")} (matched from the version, not tested)
                </span>
              )}
            </dd>
          </div>
        )}
        {resolved && h.delegation && (
          <div>
            <dt className="inline text-[var(--muted-foreground)]">Delegated to: </dt>
            <dd className="inline">
              {h.delegation.provider}
              <span className="block break-all font-mono text-[11px] text-[var(--muted-foreground)]">{h.delegation.ns.join(", ")}</span>
            </dd>
          </div>
        )}
        {probed && h.http && (
          <>
            <div>
              <dt className="inline text-[var(--muted-foreground)]">Web: </dt>
              <dd className="inline">
                <span className="font-mono">[{h.http.status}]</span> {h.http.title}
                {guided && <span className="text-[var(--muted-foreground)]"> ({statusMeaning(h.http.status)})</span>}
              </dd>
            </div>
            {h.http.tech && h.http.tech.length > 0 && (
              <div>
                <dt className="inline text-[var(--muted-foreground)]">Tech: </dt>
                <dd className="inline font-mono">{h.http.tech.join(", ")}</dd>
              </div>
            )}
          </>
        )}
        {probed && !h.http && !cluster && <div className="text-[var(--muted-foreground)]">No web service answered.</div>}
        {scanned && (
          <div>
            <dt className="text-[var(--muted-foreground)]">Open ports:</dt>
            <dd className="font-mono">
              {(h.ports ?? []).map((p) => (
                <div key={p.port}>
                  {p.port}/{p.serviceV ?? p.service} {p.version ?? ""}
                </div>
              ))}
            </dd>
          </div>
        )}
        {tlsIssues !== undefined && (
          <div>
            <dt className="inline text-[var(--muted-foreground)]">{tools.includes("testssl.sh") ? "TLS: " : "Certificate: "}</dt>
            <dd className="inline">
              {tlsIssues.length > 0 ? (
                <span className="font-mono text-rose-600 dark:text-rose-400">
                  {tlsIssues
                    .map((i) => (i === "deprecated" ? `still offers ${tlsProtocols(h).filter((p) => DEPRECATED_PROTOCOLS.includes(p)).join(", ")}` : i))
                    .join(", ")}
                </span>
              ) : (
                "no problems found"
              )}
            </dd>
          </div>
        )}
        {takeovers.length > 0 && (
          <div>
            <dt className="inline text-[var(--muted-foreground)]">Takeover: </dt>
            <dd className="inline">
              <span className={cn("mr-1 rounded px-1 text-[10px] uppercase", SEVERITY_CLASS.high)}>high</span>
              claimable on {h.takeover ?? "the vendor platform"}
            </dd>
          </div>
        )}
        {nucleiIds.length > 0 && (
          <div>
            <dt className="text-[var(--muted-foreground)]">nuclei findings:</dt>
            <dd>
              <ul className="font-mono">
                {nucleiIds
                  .filter((id) => !id.includes(":"))
                  .map((id) => (
                    <li key={id}>
                      <span className={cn("mr-1 rounded px-1 text-[10px] uppercase", SEVERITY_CLASS[severityOf(id)])}>{severityOf(id)}</span>
                      {id}
                    </li>
                  ))}
                {nucleiIds.some((id) => id.includes(":")) && (
                  <li className="text-[var(--muted-foreground)]">+ {nucleiIds.filter((id) => id.includes(":")).length} info matches</li>
                )}
              </ul>
            </dd>
          </div>
        )}
        {secrets.length > 0 && (
          <div>
            <dt className="inline text-[var(--muted-foreground)]">Secrets in its repos: </dt>
            <dd className="inline font-mono">
              {secrets.map((d) => `${d}${run.verified.includes(`${host} ${d}`) ? " (verified)" : ""}`).join(", ")}
            </dd>
          </div>
        )}
        {fetched.length > 0 && (
          <div>
            <dt className="inline text-[var(--muted-foreground)]">Fetched: </dt>
            <dd className="inline break-all font-mono">{fetched.join(", ")}</dd>
          </div>
        )}
        {!probed && !resolved && !scanned && vulns.length === 0 && secrets.length === 0 && tlsIssues === undefined && !run.indexed.includes(host) && !checkedWhois && (
          <p className="text-[var(--muted-foreground)]">{actions.length > 0 && !guided ? "Only the name so far. Find out more:" : "Only the name so far. You'll learn more as you investigate it."}</p>
        )}
      </dl>

      {!guided && actions.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {actions.map((a) => (
            <Button key={a.tool} size="sm" variant="outline" onClick={() => onType(a.cmd)} disabled={disabled} className={cn(a.done && "opacity-60")}>
              {a.label}
            </Button>
          ))}
        </div>
      )}

      {ready && (
        <div className="mt-3 rounded-md border border-amber-500/50 bg-amber-500/10 p-2">
          <p className="mb-2 text-xs font-semibold">Your call: is this a security finding?</p>
          <div className="flex gap-2">
            <Button size="sm" variant="destructive" onClick={() => onCall(host, "finding")} disabled={disabled}>
              <Flag className="mr-1 h-3.5 w-3.5" aria-hidden /> Report finding
            </Button>
            <Button size="sm" variant="outline" onClick={() => onCall(host, "fine")} disabled={disabled}>
              <ThumbsUp className="mr-1 h-3.5 w-3.5" aria-hidden /> It&apos;s fine
            </Button>
          </div>
        </div>
      )}
      {call && !made && !ready && (
        <p className="mt-2 text-xs text-[var(--muted-foreground)]">
          You&apos;ll be asked to judge this host once you&apos;ve{" "}
          {AFTER_TEXT[call.after]}.
        </p>
      )}
      {call && made && (
        <div
          className={cn(
            "mt-3 rounded-md border p-2 text-xs",
            made.verdict === call.verdict ? "border-emerald-500/50 bg-emerald-500/10" : "border-rose-500/50 bg-rose-500/10"
          )}
          role="status"
        >
          <p className="font-semibold">
            {made.verdict === call.verdict ? "✓ Right call" : "✗ Not quite"}: it&apos;s {call.verdict === "finding" ? "a finding" : "fine"}.
          </p>
          <p className="mt-1">{call.why}</p>
        </div>
      )}
    </section>
  );
}
