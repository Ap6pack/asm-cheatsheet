import type { ReportPriority, TriageLab, TriageReport } from "@/lib/content/types";

/**
 * The findings report a learner writes after passing a triage lab.
 *
 * Kept separate from React so the rules (what counts as finished, how the
 * report is ordered, what the exported file says) can be tested on their own.
 */

export type { ReportPriority };

export interface ReportEntry {
  id: string;
  priority: ReportPriority;
  why: string;
  fix: string;
}

export interface ReportDraft {
  summary: string;
  author: string;
  /** Decided findings. Within a priority, array order is report order. */
  entries: ReportEntry[];
  updatedAt?: string;
}

export const EMPTY_DRAFT: ReportDraft = { summary: "", author: "", entries: [] };

export const PRIORITIES: { value: ReportPriority; label: string }[] = [
  { value: "now", label: "Fix now" },
  { value: "next", label: "Fix next" },
  { value: "backlog", label: "Backlog" },
  { value: "leave-out", label: "Leave out" },
];

export function priorityLabel(value: ReportPriority): string {
  return PRIORITIES.find((p) => p.value === value)!.label;
}

/** Only findings someone has to act on soon need writing up in full. */
export function needsWriteUp(entry: ReportEntry): boolean {
  return entry.priority === "now" || entry.priority === "next";
}

/** Entries for findings the lab still has, so an edited lab can't break a draft. */
function known(report: TriageReport, draft: ReportDraft): ReportEntry[] {
  const ids = new Set(report.findings.map((f) => f.id));
  return draft.entries.filter((e) => ids.has(e.id));
}

export function entriesFor(
  report: TriageReport,
  draft: ReportDraft,
  priority: ReportPriority
): ReportEntry[] {
  return known(report, draft).filter((e) => e.priority === priority);
}

/** Set a finding's priority. Text already written for it is kept. */
export function setPriority(
  draft: ReportDraft,
  id: string,
  priority: ReportPriority
): ReportDraft {
  const old = draft.entries.find((e) => e.id === id);
  if (old?.priority === priority) return draft;
  // Joining a group puts the finding at the end of it.
  return {
    ...draft,
    entries: [
      ...draft.entries.filter((e) => e.id !== id),
      { why: "", fix: "", ...old, id, priority },
    ],
  };
}

export function writeUp(
  draft: ReportDraft,
  id: string,
  text: Partial<Pick<ReportEntry, "why" | "fix">>
): ReportDraft {
  return {
    ...draft,
    entries: draft.entries.map((e) => (e.id === id ? { ...e, ...text } : e)),
  };
}

/** Swap a finding with the one above it in the same priority group. */
export function moveUp(draft: ReportDraft, id: string): ReportDraft {
  const at = draft.entries.findIndex((e) => e.id === id);
  if (at < 0) return draft;
  const { priority } = draft.entries[at];
  const above = draft.entries.slice(0, at).findLastIndex((e) => e.priority === priority);
  if (above < 0) return draft;
  const entries = [...draft.entries];
  [entries[above], entries[at]] = [entries[at], entries[above]];
  return { ...draft, entries };
}

/** What is left to do before the report can be exported, in plain words. */
export function remaining(report: TriageReport, draft: ReportDraft): string[] {
  const entries = known(report, draft);
  const todo: string[] = [];

  const undecided = report.findings.length - entries.length;
  if (undecided > 0) {
    todo.push(
      undecided === 1
        ? "Decide on 1 more finding"
        : `Decide on ${undecided} more findings`
    );
  }

  const toWrite = entries.filter(needsWriteUp);
  if (undecided === 0 && toWrite.length === 0) {
    todo.push("Mark at least one finding as Fix now or Fix next");
  }
  const unwritten = toWrite.filter((e) => !e.why.trim() || !e.fix.trim()).length;
  if (unwritten > 0) {
    todo.push(
      unwritten === 1 ? "Finish 1 write-up" : `Finish ${unwritten} write-ups`
    );
  }
  if (!draft.summary.trim()) todo.push("Write the summary");
  return todo;
}

export interface ReportItem {
  id: string;
  title: string;
  asset: string;
  evidence: { label: string; line: string };
  why: string;
  fix: string;
}

export interface FinishedReport {
  title: string;
  notice: string;
  date?: string;
  author: string;
  summary: string;
  groups: { heading: string; items: ReportItem[] }[];
  backlog: { id: string; title: string; asset: string }[];
}

export function reportNotice(lab: TriageLab, report: TriageReport): string {
  return `Training exercise from the ASM Cheatsheet lab “${lab.title}”. ${report.organisation} is a fictional company and these findings are invented.`;
}

export function buildReport(
  lab: TriageLab,
  report: TriageReport,
  draft: ReportDraft
): FinishedReport {
  const finding = (id: string) => report.findings.find((f) => f.id === id)!;
  const item = (e: ReportEntry): ReportItem => {
    const f = finding(e.id);
    const artifact = lab.artifacts.find((a) => a.id === f.evidence.artifactId)!;
    return {
      id: f.id,
      title: f.title,
      asset: f.asset,
      // Tool output is padded into columns, which only makes sense in a terminal.
      evidence: { label: artifact.label, line: f.evidence.line.trim().replace(/\s{2,}/g, "  ") },
      why: e.why.trim(),
      fix: e.fix.trim(),
    };
  };

  return {
    title: `External findings: ${report.organisation}`,
    notice: reportNotice(lab, report),
    date: draft.updatedAt && formatDate(draft.updatedAt),
    author: draft.author.trim(),
    summary: draft.summary.trim(),
    groups: (["now", "next"] as const)
      .map((p) => ({
        heading: priorityLabel(p),
        items: entriesFor(report, draft, p).map(item),
      }))
      .filter((g) => g.items.length > 0),
    backlog: entriesFor(report, draft, "backlog").map((e) => {
      const { id, title, asset } = finding(e.id);
      return { id, title, asset };
    }),
  };
}

function formatDate(iso: string): string {
  return new Intl.DateTimeFormat("en-GB", { dateStyle: "long" }).format(new Date(iso));
}

export function toMarkdown(r: FinishedReport): string {
  const out: string[] = [`# ${r.title}`, "", `> ${r.notice}`, ""];
  const byline = [r.author && `Prepared by ${r.author}`, r.date].filter(Boolean);
  if (byline.length) out.push(byline.join(", "), "");
  out.push("## Summary", "", r.summary, "");
  for (const group of r.groups) {
    out.push(`## ${group.heading}`, "");
    group.items.forEach((item, i) => {
      out.push(
        `### ${i + 1}. ${item.title}`,
        "",
        `**Asset:** ${item.asset}`,
        "",
        `**Why it matters:** ${item.why}`,
        "",
        `**What to do:** ${item.fix}`,
        "",
        `**Evidence (${item.evidence.label}):**`,
        "",
        "```text",
        item.evidence.line,
        "```",
        ""
      );
    });
  }
  if (r.backlog.length) {
    out.push("## Backlog", "");
    for (const b of r.backlog) out.push(`- ${b.title} (${b.asset})`);
    out.push("");
  }
  return out.join("\n");
}
