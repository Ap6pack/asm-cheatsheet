"use client";

import * as React from "react";
import { ArrowUp, Check, Copy, Download, FileText, Printer, RotateCcw } from "lucide-react";
import { cn } from "@/lib/utils/cn";
import { useReportStore } from "@/lib/stores";
import type { TriageLab, TriageReport } from "@/lib/content/types";
import {
  buildReport,
  EMPTY_DRAFT,
  entriesFor,
  moveUp,
  needsWriteUp,
  PRIORITIES,
  priorityLabel,
  remaining,
  setPriority,
  toMarkdown,
  writeUp,
  type FinishedReport,
} from "@/lib/labs/report";

const buttonClass =
  "flex items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--background-card)] px-3 py-1.5 text-sm transition-colors hover:border-[var(--primary)] disabled:opacity-50 disabled:hover:border-[var(--border)]";
const fieldClass =
  "mt-1 w-full rounded-md border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-sm";
const hintClass = "text-xs text-[var(--muted-foreground)]";

/**
 * Turns a passed triage lab into a findings report the learner can keep.
 * Everything stays in the browser: the draft is saved locally and the exports
 * are made on the page.
 */
export function ReportBuilder({ lab, report }: { lab: TriageLab; report: TriageReport }) {
  const id = React.useId();
  const draft = useReportStore((s) => s.drafts[lab.slug]) ?? EMPTY_DRAFT;
  const updateDraft = useReportStore((s) => s.updateDraft);
  const clearDraft = useReportStore((s) => s.clearDraft);
  const [message, setMessage] = React.useState("");
  const [comparing, setComparing] = React.useState(false);

  const change = (fn: Parameters<typeof updateDraft>[1]) => {
    setMessage("");
    updateDraft(lab.slug, fn);
  };

  const todo = remaining(report, draft);
  const ready = todo.length === 0;
  const finished = buildReport(lab, report, draft);
  const priorityOf = (findingId: string) =>
    draft.entries.find((e) => e.id === findingId)?.priority;
  const toWrite = [
    ...entriesFor(report, draft, "now"),
    ...entriesFor(report, draft, "next"),
  ].filter(needsWriteUp);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(toMarkdown(finished));
      setMessage("Report copied.");
    } catch {
      setMessage("Your browser blocked copying. Download the report instead.");
    }
  };

  const download = () => {
    const url = URL.createObjectURL(
      new Blob([toMarkdown(finished)], { type: "text/markdown;charset=utf-8" })
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = `findings-report-${lab.slug}.md`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 0);
    setMessage("Report downloaded.");
  };

  const print = () => {
    // The print stylesheet shows only the report while this is set.
    const root = document.documentElement;
    root.dataset.print = "report";
    window.addEventListener("afterprint", () => delete root.dataset.print, { once: true });
    window.print();
  };

  const startOver = () => {
    if (!window.confirm("Delete this report and start again?")) return;
    clearDraft(lab.slug);
    setComparing(false);
    setMessage("");
  };

  return (
    <section
      aria-labelledby={`${id}-title`}
      className="rounded-xl border border-[var(--border)] bg-[var(--background-card)] p-4"
    >
      <h3 id={`${id}-title`} className="flex items-center gap-2 font-semibold">
        <FileText className="h-5 w-5" />
        Write the report
      </h3>
      <p className="mt-1 text-sm text-[var(--muted-foreground)]">
        Turn your decisions into a findings report you can keep. Your draft is
        saved in this browser and isn&apos;t sent anywhere.
      </p>

      <h4 className="mt-6 font-medium">1. Decide what goes in</h4>
      <p className={hintClass}>
        Leave out anything that is working as it should.
      </p>
      <ul className="mt-3 space-y-3">
        {report.findings.map((f) => (
          <li key={f.id}>
            <fieldset className="rounded-md border border-[var(--border)] p-3">
              <legend className="sr-only">{f.title}</legend>
              <p className="text-sm font-medium" aria-hidden>
                {f.title}
              </p>
              <p className="break-words font-mono text-xs text-[var(--muted-foreground)]">
                {f.asset}
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                {PRIORITIES.map((p) => (
                  <label
                    key={p.value}
                    className={cn(
                      "flex cursor-pointer items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs transition-colors",
                      priorityOf(f.id) === p.value
                        ? "border-[var(--primary)] bg-[var(--background-elevated)]"
                        : "border-[var(--border)] hover:border-[var(--primary)]"
                    )}
                  >
                    <input
                      type="radio"
                      name={`${id}-${f.id}`}
                      checked={priorityOf(f.id) === p.value}
                      onChange={() => change((d) => setPriority(d, f.id, p.value))}
                      className="accent-[var(--primary)]"
                    />
                    {p.label}
                  </label>
                ))}
              </div>
            </fieldset>
          </li>
        ))}
      </ul>

      <h4 className="mt-6 font-medium">2. Write up what needs fixing</h4>
      {toWrite.length === 0 ? (
        <p className={hintClass}>
          Findings you mark as Fix now or Fix next appear here.
        </p>
      ) : (
        <>
          <p className={hintClass}>
            Write for someone who has to act on it but hasn&apos;t seen the scan.
            Put the most urgent first.
          </p>
          <ol className="mt-3 space-y-4">
            {toWrite.map((entry, i) => {
              const f = report.findings.find((x) => x.id === entry.id)!;
              const canMoveUp = i > 0 && toWrite[i - 1].priority === entry.priority;
              return (
                <li key={entry.id} className="rounded-md border border-[var(--border)] p-3">
                  <div className="flex items-start justify-between gap-3">
                    <p className="text-sm font-medium">
                      {f.title}
                      <span className="block text-xs font-normal text-[var(--muted-foreground)]">
                        {priorityLabel(entry.priority)}
                      </span>
                    </p>
                    {canMoveUp && (
                      <button
                        type="button"
                        aria-label={`Move up: ${f.title}`}
                        onClick={() => change((d) => moveUp(d, entry.id))}
                        className={cn(buttonClass, "shrink-0 text-xs")}
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                        Move up
                      </button>
                    )}
                  </div>
                  <TextField
                    label="Why it matters"
                    context={f.title}
                    hint="Who could reach it, and what would they get?"
                    value={entry.why}
                    onChange={(why) => change((d) => writeUp(d, entry.id, { why }))}
                  />
                  <TextField
                    label="What to do"
                    context={f.title}
                    hint="Name the fix. Say what to check afterwards."
                    value={entry.fix}
                    onChange={(fix) => change((d) => writeUp(d, entry.id, { fix }))}
                  />
                </li>
              );
            })}
          </ol>
        </>
      )}

      <h4 className="mt-6 font-medium">3. Sum it up</h4>
      <TextField
        label="Summary for your manager"
        hint="Two or three sentences. Start with what gets fixed first and why."
        value={draft.summary}
        maxLength={600}
        onChange={(summary) => change((d) => ({ ...d, summary }))}
      />
      <label className="mt-3 block text-sm">
        Your name (optional)
        <input
          type="text"
          value={draft.author}
          maxLength={80}
          autoComplete="off"
          onChange={(e) => {
            const author = e.target.value;
            change((d) => ({ ...d, author }));
          }}
          className={fieldClass}
        />
      </label>

      {ready ? (
        <>
          <h4 className="mt-6 font-medium">4. Keep your report</h4>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" onClick={print} className={buttonClass}>
              <Printer className="h-4 w-4" />
              Print or save as PDF
            </button>
            <button type="button" onClick={download} className={buttonClass}>
              <Download className="h-4 w-4" />
              Download as Markdown
            </button>
            <button type="button" onClick={copy} className={buttonClass}>
              {message === "Report copied." ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
              Copy
            </button>
            <button
              type="button"
              aria-expanded={comparing}
              onClick={() => setComparing((v) => !v)}
              className={buttonClass}
            >
              {comparing ? "Hide the example" : "Compare with an example"}
            </button>
          </div>
          {comparing && <Comparison report={report} priorityOf={priorityOf} />}
          <ReportSheet report={finished} />
        </>
      ) : (
        <div className="mt-6 rounded-md bg-[var(--muted)] p-3 text-sm">
          <p className="font-medium">Left to do before you can export</p>
          <ul className="mt-1 list-disc pl-5 text-[var(--muted-foreground)]">
            {todo.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="mt-4 flex items-center justify-between gap-3">
        <p aria-live="polite" className="text-sm text-[var(--muted-foreground)]">
          {message}
        </p>
        {draft.updatedAt && (
          <button type="button" onClick={startOver} className={buttonClass}>
            <RotateCcw className="h-4 w-4" />
            Start over
          </button>
        )}
      </div>
    </section>
  );
}

function TextField({
  label,
  context,
  hint,
  value,
  maxLength = 400,
  onChange,
}: {
  label: string;
  /** Tells repeated fields apart for screen readers. */
  context?: string;
  hint: string;
  value: string;
  maxLength?: number;
  onChange: (value: string) => void;
}) {
  const id = React.useId();
  return (
    <div className="mt-3">
      <label htmlFor={id} className="text-sm">
        {label}
        {context && <span className="sr-only">: {context}</span>}
      </label>
      <p id={`${id}-hint`} className={hintClass}>
        {hint}
      </p>
      <textarea
        id={id}
        aria-describedby={`${id}-hint`}
        rows={3}
        maxLength={maxLength}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={fieldClass}
      />
    </div>
  );
}

function Comparison({
  report,
  priorityOf,
}: {
  report: TriageReport;
  priorityOf: (id: string) => ReturnType<typeof entriesFor>[number]["priority"] | undefined;
}) {
  return (
    <div className="mt-4 rounded-md border border-[var(--border)] p-4 text-sm">
      <p className="font-medium">One way to call it</p>
      <p className="mt-1 text-[var(--muted-foreground)]">
        If yours differs, check that your report gives the reason.
      </p>
      <p className="mt-3">{report.exampleSummary}</p>
      <ul className="mt-4 space-y-4">
        {report.findings.map((f) => {
          const yours = priorityOf(f.id);
          return (
            <li key={f.id}>
              <p className="font-medium">{f.title}</p>
              <p className="text-xs text-[var(--muted-foreground)]">
                {yours === f.example.priority
                  ? `Both: ${priorityLabel(f.example.priority)}`
                  : `Example: ${priorityLabel(f.example.priority)}. Yours: ${yours ? priorityLabel(yours) : "not decided"}.`}
              </p>
              <p className="mt-1">{f.example.why}</p>
              {f.example.fix && <p className="mt-1">{f.example.fix}</p>}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** The finished report, as shown on the page and on paper. */
function ReportSheet({ report }: { report: FinishedReport }) {
  const byline = [report.author && `Prepared by ${report.author}`, report.date]
    .filter(Boolean)
    .join(", ");
  return (
    <article
      aria-label="Your report"
      className="report-sheet mt-4 break-words rounded-md border border-[var(--border)] bg-[var(--background)] p-5 text-sm"
    >
      <h2 className="text-xl font-semibold">{report.title}</h2>
      {byline && <p className="mt-1">{byline}</p>}
      <p className="mt-2 text-xs text-[var(--muted-foreground)]">{report.notice}</p>
      <p className="mt-4 whitespace-pre-line">{report.summary}</p>
      {report.groups.map((group) => (
        <section key={group.heading} className="mt-5">
          <h3 className="border-b border-[var(--border)] pb-1 text-base font-semibold">
            {group.heading}
          </h3>
          <ol className="mt-2 list-decimal space-y-3 pl-5">
            {group.items.map((item) => (
              <li key={item.id} className="report-item">
                <p className="font-medium">{item.title}</p>
                <p className="text-xs">{item.asset}</p>
                <p className="mt-1 whitespace-pre-line">{item.why}</p>
                <p className="mt-1 whitespace-pre-line">
                  <strong>What to do:</strong> {item.fix}
                </p>
                <p className="mt-1 text-xs text-[var(--muted-foreground)]">
                  Evidence from {item.evidence.label}:{" "}
                  <span className="font-mono">{item.evidence.line}</span>
                </p>
              </li>
            ))}
          </ol>
        </section>
      ))}
      {report.backlog.length > 0 && (
        <section className="mt-5">
          <h3 className="border-b border-[var(--border)] pb-1 text-base font-semibold">Backlog</h3>
          <ul className="mt-2 list-disc pl-5">
            {report.backlog.map((b) => (
              <li key={b.id}>
                {b.title} <span className="text-xs">({b.asset})</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </article>
  );
}
