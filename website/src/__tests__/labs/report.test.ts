import { beforeEach, describe, expect, it } from "vitest";
import { extractLabs, validateLab } from "@/lib/content/extractors";
import type { TriageLab, TriageReport } from "@/lib/content/types";
import {
  buildReport,
  EMPTY_DRAFT,
  entriesFor,
  moveUp,
  remaining,
  setPriority,
  toMarkdown,
  writeUp,
  type ReportDraft,
} from "@/lib/labs/report";
import { useReportStore } from "@/lib/stores";

type ReportLab = TriageLab & { report: TriageReport };
const labs = extractLabs().filter(
  (l): l is ReportLab => l.kind === "triage" && l.report !== undefined
);
const lab = labs.find((l) => l.slug === "triage-prioritize-findings")!;

/** The lab's own example, entered as a learner would. */
function exampleDraft({ report }: ReportLab): ReportDraft {
  let draft: ReportDraft = { ...EMPTY_DRAFT, summary: report.exampleSummary };
  for (const f of report.findings) {
    draft = setPriority(draft, f.id, f.example.priority);
    draft = writeUp(draft, f.id, { why: f.example.why, fix: f.example.fix ?? "" });
  }
  return draft;
}

describe("report draft", () => {
  it("keeps written text when a finding changes priority", () => {
    let draft = setPriority(EMPTY_DRAFT, "a", "now");
    draft = writeUp(draft, "a", { why: "Because" });
    draft = setPriority(setPriority(draft, "a", "backlog"), "a", "next");
    expect(draft.entries).toEqual([{ id: "a", priority: "next", why: "Because", fix: "" }]);
  });

  it("moves a finding up past others in its own group only", () => {
    let draft = EMPTY_DRAFT;
    draft = setPriority(draft, "a", "now");
    draft = setPriority(draft, "b", "next");
    draft = setPriority(draft, "c", "now");
    draft = moveUp(draft, "c");
    expect(draft.entries.filter((e) => e.priority === "now").map((e) => e.id)).toEqual(["c", "a"]);
    expect(moveUp(draft, "b")).toBe(draft);
    expect(moveUp(draft, "ghost")).toBe(draft);
  });

  it("says what is left until everything is decided and written", () => {
    expect(remaining(lab.report, EMPTY_DRAFT)).toEqual([
      "Decide on 9 more findings",
      "Write the summary",
    ]);
    const draft = exampleDraft(lab);
    expect(remaining(lab.report, draft)).toEqual([]);
    expect(remaining(lab.report, writeUp(draft, "git", { fix: "  " }))).toEqual([
      "Finish 1 write-up",
    ]);
  });

  it("asks for at least one finding to act on", () => {
    let draft: ReportDraft = { ...EMPTY_DRAFT, summary: "s" };
    for (const f of lab.report.findings) draft = setPriority(draft, f.id, "backlog");
    expect(remaining(lab.report, draft)).toEqual([
      "Mark at least one finding as Fix now or Fix next",
    ]);
  });

  it("ignores saved findings the lab no longer has", () => {
    const draft = setPriority(exampleDraft(lab), "retired-finding", "now");
    expect(entriesFor(lab.report, draft, "now").map((e) => e.id)).not.toContain("retired-finding");
    expect(() => buildReport(lab, lab.report, draft)).not.toThrow();
  });
});

describe("exported report", () => {
  it("orders by priority, omits left-out findings and always says it is an exercise", () => {
    let draft = setPriority(exampleDraft(lab), "headers", "leave-out");
    draft = moveUp({ ...draft, author: " Sam ", updatedAt: "2027-04-16T15:00:00Z" }, "shop-sqli");
    const md = toMarkdown(buildReport(lab, lab.report, draft));

    expect(md).toContain("Northwind is a fictional company and these findings are invented.");
    expect(md).toContain("Prepared by Sam, 16 April 2027");
    const at = ["## Summary", "## Fix now", "SQL injection", "Code folder", "## Fix next", "## Backlog"].map(
      (s) => md.indexOf(s, md.indexOf("## Summary"))
    );
    expect(at).not.toContain(-1);
    expect(md).not.toContain("Security headers missing");
    expect(md.indexOf("### 1. SQL injection")).toBeLessThan(md.indexOf("### 2. Code folder"));
    expect(md.indexOf("## Fix now")).toBeLessThan(md.indexOf("## Fix next"));
    expect(md.indexOf("## Fix next")).toBeLessThan(md.indexOf("## Backlog"));
  });

  it("can be finished from the example in every lab that offers one", () => {
    expect(labs.length).toBeGreaterThanOrEqual(2);
    for (const l of labs) {
      expect(remaining(l.report, exampleDraft(l))).toEqual([]);
      // Example text has to fit the fields a learner gets.
      for (const { example } of l.report.findings) {
        expect(example.why.length).toBeLessThanOrEqual(400);
        expect(example.fix?.length ?? 0).toBeLessThanOrEqual(400);
      }
      expect(l.report.exampleSummary.length).toBeLessThanOrEqual(600);
    }
  });
});

describe("report validation", () => {
  const broken = (edit: (l: ReportLab) => void) => {
    const copy = structuredClone(lab);
    edit(copy);
    return () => validateLab(copy, "t.json");
  };

  it("accepts the shipped lab", () => {
    expect(broken(() => {})).not.toThrow();
  });

  it("rejects evidence that is not a line of the lab's output", () => {
    expect(broken((l) => { l.report.findings[0].evidence.line = "made up"; })).toThrow(/not a line/);
    expect(broken((l) => { l.report.findings[0].evidence.artifactId = "ghost"; })).toThrow(/unknown artifact/);
  });

  it("rejects duplicate findings, unknown priorities and a missing fix", () => {
    expect(broken((l) => { l.report.findings[1].id = l.report.findings[0].id; })).toThrow(/duplicate/);
    expect(broken((l) => { l.report.findings[0].example.priority = "soon" as never; })).toThrow(/priority/);
    expect(broken((l) => { delete l.report.findings[0].example.fix; })).toThrow(/needs a "fix"/);
  });

  it("is only for fictional labs", () => {
    expect(
      broken((l) => {
        l.fictional = false;
        l.source = { label: "S", url: "https://example.com" };
      })
    ).toThrow(/fictional labs only/);
  });
});

describe("saved drafts", () => {
  beforeEach(() => {
    localStorage.clear();
    useReportStore.setState({ drafts: {} });
  });

  it("saves per lab, dates the change and clears one lab at a time", () => {
    const { updateDraft, clearDraft } = useReportStore.getState();
    updateDraft("a", (d) => setPriority(d, "x", "now"));
    updateDraft("b", (d) => setPriority(d, "y", "next"));
    const saved = JSON.parse(localStorage.getItem("asm-reports")!).state.drafts;
    expect(saved.a.entries[0].id).toBe("x");
    expect(saved.a.updatedAt).toBeTruthy();
    clearDraft("a");
    expect(Object.keys(useReportStore.getState().drafts)).toEqual(["b"]);
  });
});
