import { fail, type CommandHandler } from "../shell/types";
import type { WorldWorkflowFinding, ZizmorAudit } from "../types";

/**
 * World 12's first tool: zizmor, a static analyser for GitHub Actions
 * workflows. The simulation audits remote repositories ("owner/repo") on the
 * GitHub (Enterprise) host named by --gh-hostname or GH_HOST, using the
 * findings each repository declares in `world.repos[].workflows`.
 */

export const ZIZMOR_TITLES: Record<ZizmorAudit, string> = {
  "dangerous-triggers": "use of fundamentally insecure workflow trigger",
  "template-injection": "code injection via template expansion",
  "known-vulnerable-actions": "action has a known vulnerability",
  "excessive-permissions": "overly broad permissions",
  artipacked: "credential persistence through GitHub Actions artifacts",
};

const SEVERITIES = ["unknown", "informational", "low", "medium", "high"] as const;
const CONFIDENCES = ["unknown", "low", "medium", "high"] as const;
const LABEL: Record<string, string> = { high: "error", medium: "warning", low: "help", informational: "info" };
const USAGE = "Usage: zizmor [OPTIONS] <INPUTS>...";
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

export const zizmor: CommandHandler = (args, ctx) => {
  const inputs: string[] = [];
  let minSeverity = "unknown";
  let minConfidence = "unknown";
  let ghHost: string | undefined;
  let token: string | undefined;
  let format = "plain";
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    const [flag, inline] = a.startsWith("--") && a.includes("=") ? [a.slice(0, a.indexOf("=")), a.slice(a.indexOf("=") + 1)] : [a, undefined];
    const value = () => inline ?? args[++i];
    if (flag === "-h" || flag === "--help") {
      return fail([
        "Static analysis for GitHub Actions",
        "",
        USAGE,
        "",
        "Arguments:",
        "  <INPUTS>...  The inputs to audit: workflow files, directories, or owner/repo[@ref] on GitHub",
        "",
        "Options:",
        "      --min-severity <MIN_SEVERITY>      [possible values: unknown, informational, low, medium, high]",
        "      --min-confidence <MIN_CONFIDENCE>  [possible values: unknown, low, medium, high]",
        "      --gh-token <GH_TOKEN>              The GitHub API token to use [env: GH_TOKEN=]",
        "      --gh-hostname <GH_HOSTNAME>        The GitHub Server Hostname. Defaults to github.com [env: GH_HOST=]",
        "      --format <FORMAT>                  The output format to emit [possible values: plain, json, sarif, github]",
        "  -q, --quiet                            Don't show progress bars or logs",
      ], 0, "info");
    }
    if (flag === "-V" || flag === "--version") return { stdout: ["zizmor 1.9.0"], stderr: [], exitCode: 0 };
    if (flag === "--min-severity") {
      minSeverity = value() ?? "";
      if (!(SEVERITIES as readonly string[]).includes(minSeverity)) return fail(`error: invalid value '${minSeverity}' for '--min-severity <MIN_SEVERITY>'`, 2);
    } else if (flag === "--min-confidence") {
      minConfidence = value() ?? "";
      if (!(CONFIDENCES as readonly string[]).includes(minConfidence)) return fail(`error: invalid value '${minConfidence}' for '--min-confidence <MIN_CONFIDENCE>'`, 2);
    } else if (flag === "--gh-hostname") ghHost = value();
    else if (flag === "--gh-token") token = value();
    else if (flag === "--format") {
      format = value() ?? "";
      if (format === "sarif" || format === "github") return fail(`sim: --format ${format} isn't simulated. Use plain or json.`, 1, "info");
      if (format !== "plain" && format !== "json") return fail(`error: invalid value '${format}' for '--format <FORMAT>'`, 2);
    } else if (["-q", "--quiet", "--no-progress", "--offline-audits-only", "--no-online-audits"].includes(flag)) continue;
    else if (flag === "--persona" || flag === "--config" || flag === "--cache-dir" || flag === "--color") value();
    else if (a.startsWith("-")) return fail([`error: unexpected argument '${a}' found`, "", USAGE], 2);
    else inputs.push(a);
  }
  if (inputs.length === 0) return fail(["error: the following required arguments were not provided:", "  <INPUTS>...", "", USAGE], 2);

  const host = ghHost ?? ctx.state.env.GH_HOST ?? "github.com";
  token ??= ctx.state.env.GH_TOKEN ?? ctx.state.env.GITHUB_TOKEN;
  const findings: { repo: string; file: string; f: WorldWorkflowFinding }[] = [];
  for (const input of inputs) {
    const m = /^([\w.-]+)\/([\w.-]+?)(?:@\S+)?$/.exec(input);
    if (!m || ctx.state.files[input] !== undefined || input.startsWith(".")) {
      return fail(`sim: only remote repositories are simulated here: zizmor owner/repo (the repositories live on ${ctx.state.env.GH_HOST ?? "your GitHub server"}).`, 1, "info");
    }
    if (!token) {
      return fail(["fatal: no audit was performed", `can't retrieve remote repository ${input}: remote inputs require a GitHub token (--gh-token or GH_TOKEN)`], 1);
    }
    const slug = `${m[1]}/${m[2]}`;
    const repo = ctx.world.repos?.find((r) => r.host === host && r.url.replace(/\.git$/, "") === `https://${host}/${slug}`);
    if (!repo) {
      return fail(["fatal: no audit was performed", `can't retrieve remote repository ${slug}: request to https://${host === "github.com" ? "api.github.com" : `${host}/api/v3`}/repos/${slug} failed: 404 Not Found`], 1);
    }
    const reported: string[] = [];
    for (const wf of repo.workflows ?? []) {
      for (const f of wf.findings) {
        if (SEVERITIES.indexOf(f.severity) < SEVERITIES.indexOf(minSeverity as (typeof SEVERITIES)[number])) continue;
        if (CONFIDENCES.indexOf(f.confidence) < CONFIDENCES.indexOf(minConfidence as (typeof CONFIDENCES)[number])) continue;
        findings.push({ repo: slug, file: wf.file, f });
        reported.push(f.audit);
      }
    }
    ctx.events.push({ type: "audit", repo: slug, audits: [...new Set(reported)] });
  }
  findings.sort((a, b) => SEVERITIES.indexOf(b.f.severity) - SEVERITIES.indexOf(a.f.severity));
  const worst = findings.length ? 10 + SEVERITIES.indexOf(findings[0].f.severity) : 0;

  if (format === "json") {
    const body = findings.map(({ repo, file, f }) => ({
      ident: f.audit,
      desc: ZIZMOR_TITLES[f.audit],
      determinations: { confidence: cap(f.confidence), severity: cap(f.severity) },
      locations: [{ path: `${repo}/.github/workflows/${file}`, line: f.line, annotation: f.note }],
    }));
    return { stdout: [JSON.stringify(body, null, 2)], stderr: [], exitCode: worst };
  }
  const out: string[] = [];
  for (const { repo, file, f } of findings) {
    const n = String(f.line);
    const pad = " ".repeat(n.length);
    const indent = f.code.length - f.code.trimStart().length;
    out.push(
      `${LABEL[f.severity]}[${f.audit}]: ${ZIZMOR_TITLES[f.audit]}`,
      `${pad}--> ${repo}/.github/workflows/${file}:${f.line}:${indent + 1}`,
      `${pad} |`,
      `${n} | ${f.code}`,
      `${pad} | ${" ".repeat(indent)}${"^".repeat(Math.max(1, f.code.trim().length))} ${f.note}`,
      `${pad} |`,
      `${pad} = note: audit confidence → ${cap(f.confidence)}`,
      ""
    );
  }
  const count = (s: string) => findings.filter((x) => x.f.severity === s).length;
  out.push(
    findings.length
      ? `${findings.length} finding${findings.length === 1 ? "" : "s"}: 0 unknown, ${count("informational")} informational, ${count("low")} low, ${count("medium")} medium, ${count("high")} high`
      : "No findings to report. Good job!"
  );
  return { stdout: out, stderr: [], exitCode: worst };
};
