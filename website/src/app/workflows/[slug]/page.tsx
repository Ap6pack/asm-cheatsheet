import { notFound } from "next/navigation";
import { getAllWorkflows } from "@/lib/content/loader";
import { DifficultyBadge } from "@/components/content/difficulty-badge";
import { Separator } from "@/components/ui/separator";
import { Clock, AlertTriangle } from "lucide-react";
import { SteppedRunner } from "@/components/content/stepped-runner";
import {
  renderStepBlocks,
  inlineMarkdownToHtml,
} from "@/lib/content/markdown";
import { CodeBlock } from "@/components/content/code-block";
import { AuthorizationGate } from "@/components/content/authorization-gate";
import { Breadcrumbs } from "@/components/layout/breadcrumbs";
import { BookmarkButton } from "@/components/content/bookmark-button";

/** Source file of all workflows, relative to content/; resolves their links */
const SOURCE = "examples/practical_workflows.md";

export async function generateStaticParams() {
  const workflows = await getAllWorkflows();
  return workflows.map((wf) => ({ slug: wf.slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const items = await getAllWorkflows();
  const item = items.find((w) => w.slug === slug);
  if (!item) return {};
  return {
    title: `${item.title} - Workflow`,
    description: (item.scenario || `Step-by-step ASM workflow: ${item.title}.`).slice(0, 160),
  };
}

export default async function WorkflowDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const workflows = await getAllWorkflows();
  const wf = workflows.find((w) => w.slug === slug);

  if (!wf) notFound();

  const intro = await renderStepBlocks(wf.intro, SOURCE);
  const prerequisitesHtml = wf.prerequisites
    ? await inlineMarkdownToHtml(wf.prerequisites, { sourcePath: SOURCE })
    : "";
  const outputHtml = wf.output
    ? await inlineMarkdownToHtml(wf.output, { sourcePath: SOURCE })
    : "";

  const steps = await Promise.all(
    wf.steps.map(async (step) => ({
      number: step.stepNumber,
      title: step.title,
      timeEstimate: step.timeEstimate,
      blocks: await renderStepBlocks(step.blocks, SOURCE),
    }))
  );

  return (
    <AuthorizationGate>
      <div className="max-w-4xl space-y-8">
        <Breadcrumbs title={wf.title} />
        <div>
          <div className="flex flex-wrap items-center gap-3 mb-3">
            <DifficultyBadge difficulty={wf.difficulty} />
            <BookmarkButton id={wf.slug} type="workflow" title={wf.title} />
            {wf.timeEstimate.display && (
              <span className="flex items-center gap-1 text-sm text-[var(--muted-foreground)]">
                <Clock className="h-3.5 w-3.5" />
                {wf.timeEstimate.display}
              </span>
            )}
          </div>
          <h1 className="text-3xl font-bold">{wf.title}</h1>
          {wf.scenario && (
            <p className="mt-2 text-[var(--muted-foreground)]">
              {wf.scenario}
            </p>
          )}
          {/* Markdown from the content file, through the site's pipeline
              (raw HTML dropped); links resolve to the files on GitHub */}
          {prerequisitesHtml && (
            <p className="step-prose mt-1 text-sm text-[var(--muted-foreground)]">
              <strong>Prerequisites:</strong>{" "}
              <span dangerouslySetInnerHTML={{ __html: prerequisitesHtml }} />
            </p>
          )}
          {outputHtml && (
            <p className="step-prose mt-1 text-sm text-[var(--muted-foreground)]">
              <strong>Output:</strong>{" "}
              <span dangerouslySetInnerHTML={{ __html: outputHtml }} />
            </p>
          )}
          {intro.length > 0 && (
            <div className="mt-4">
              {intro.map((block, i) =>
                block.type === "prose" ? (
                  <div
                    key={i}
                    className="step-prose mb-4"
                    dangerouslySetInnerHTML={{ __html: block.html }}
                  />
                ) : (
                  <CodeBlock key={i} code={block.code} language={block.language} />
                )
              )}
            </div>
          )}
        </div>

        {/* Authorization Warning */}
        <div className="flex items-start gap-3 rounded-lg border border-yellow-500/30 bg-yellow-50/50 p-4 dark:bg-yellow-900/10">
          <AlertTriangle className="h-5 w-5 text-yellow-600 shrink-0 mt-0.5" />
          <div className="text-sm">
            <strong>Authorization Required:</strong> Only scan domains and IP
            addresses you own or have explicit written permission to test.
          </div>
        </div>

        <Separator />

        {/* Interactive Workflow */}
        {wf.steps.length > 0 ? (
          <SteppedRunner
            id={wf.id}
            title={wf.title}
            mode="workflow"
            steps={steps}
          />
        ) : (
          <p className="text-[var(--muted-foreground)]">
            This workflow contains detailed instructions in the content below.
          </p>
        )}
      </div>
    </AuthorizationGate>
  );
}
