import Link from "next/link";
import {
  Terminal,
  Wrench,
  GitBranch,
  Shield,
  FileText,
  GraduationCap,
  FlaskConical,
  ArrowRight,
  Target,
  PlayCircle,
  Clock,
  Gamepad2,
} from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { Badge } from "@/components/ui/badge";
import { DifficultyBadge } from "@/components/content/difficulty-badge";
import { LabFigure } from "@/components/labs/lab-figure";
import type { Lab } from "@/lib/content/types";
import {
  getAllModules,
  getAllWorkflows,
  getAllScenarios,
  getAllCaseStudies,
  getAllTools,
  getAllCommands,
  getAllLabs,
  getGameLevels,
} from "@/lib/content/loader";
import { ProgressBackup } from "@/components/dashboard/progress-backup";
import { ConditionalProgress } from "@/components/dashboard/conditional-progress";

/** The lab the hero's main button opens: a real, widely known breach. */
const HERO_LAB_SLUG = "capital-one-ssrf-2019";
/** The third card after the hero and beginner labs: the most recent incident. */
const FEATURED_LAB_SLUGS = ["zeabur-shared-cluster-2026-08"];

export const metadata = {
  // Root layout supplies the default title; setting it here would double-apply
  // the "%s | ASM Cheatsheet" template on the homepage.
  description:
    "Practise attack surface management on real breaches: replay the Capital One and Codecov intrusions and try to break the attack chain, or triage real scanner output. Plus a 12-module learning path, tool guides and a command reference.",
  alternates: { canonical: "/" },
};

export default async function Home() {
  const [modules, workflows, scenarios, caseStudies, tools, commands, labs, gameLevels] =
    await Promise.all([
      getAllModules(),
      getAllWorkflows(),
      getAllScenarios(),
      getAllCaseStudies(),
      getAllTools(),
      getAllCommands(),
      getAllLabs(),
      getGameLevels(),
    ]);

  const catalog = {
    modules: Object.fromEntries(modules.map((m) => [
      `module-${m.id}`, m.successCriteria.map((criterion) => criterion.id),
    ])),
    workflows: Object.fromEntries(workflows.map((wf) => [wf.id, wf.steps.length])),
    scenarios: Object.fromEntries(scenarios.map((sc) => [`scenario-${sc.id}`, sc.phases.length])),
  };

  const heroLab =
    labs.find((l) => l.slug === HERO_LAB_SLUG) ?? labs[0];
  const beginnerLab = labs.find(
    (l) => l.difficulty === "beginner" && l.slug !== heroLab.slug
  );
  // Hero lab first, then the beginner lab, then a third pick; fall back to
  // file order so renaming a lab never empties the row.
  const featuredLabs = [
    heroLab,
    beginnerLab,
    ...FEATURED_LAB_SLUGS.map((slug) => labs.find((l) => l.slug === slug)),
    ...labs,
  ]
    .filter((l): l is Lab => Boolean(l))
    .filter((l, i, all) => all.findIndex((x) => x.slug === l.slug) === i)
    .slice(0, 3);

  return (
    <div className="space-y-12">
      {/* Hero: lead with the labs, the part no other ASM reference has */}
      <section className="py-6">
        <div className="flex items-center gap-2 mb-4">
          <Shield className="h-5 w-5 text-[var(--primary)]" />
          <span className="font-mono text-xs tracking-widest uppercase text-[var(--primary)]">
            ASM Cheatsheet · Hands-on labs
          </span>
        </div>
        <h1 className="text-4xl font-bold tracking-tight sm:text-5xl max-w-3xl">
          Practise attack surface management on real breaches
        </h1>
        <p className="mt-4 text-lg text-[var(--muted-foreground)] max-w-2xl">
          Watch a real intrusion replay step by step, then try to break the
          attack chain. Or read real scanner output and decide which findings
          actually matter.
        </p>
        <div className="mt-6 flex flex-wrap items-center gap-3">
          <Link
            href={`/labs/${heroLab.slug}`}
            className="inline-flex items-center gap-2 rounded-md bg-[var(--primary)] px-5 py-2.5 text-sm font-medium text-[var(--primary-foreground)] transition-opacity hover:opacity-90"
          >
            <PlayCircle className="h-4 w-4" />
            {heroLab.slug === HERO_LAB_SLUG
              ? "Replay the Capital One breach"
              : `Start: ${heroLab.title}`}
          </Link>
          {beginnerLab && (
            <Link
              href={`/labs/${beginnerLab.slug}`}
              className="inline-flex items-center gap-2 rounded-md border border-[var(--border)] px-5 py-2.5 text-sm font-medium transition-colors hover:border-[var(--primary)]"
            >
              New to ASM? Try a beginner lab
              <ArrowRight className="h-4 w-4" />
            </Link>
          )}
        </div>
        <p className="mt-3 text-xs text-[var(--muted-foreground)]">
          Free, with no sign-up. Your progress stays in your browser.{" "}
          <a className="underline underline-offset-2" href="#backup">Back up or restore progress</a>
        </p>
      </section>

      {/* The game: the most approachable way in */}
      <section>
        <Link
          href="/play"
          className="group flex flex-col gap-4 rounded-xl border border-cyan-500/40 bg-gradient-to-br from-slate-900 via-slate-950 to-cyan-950 p-6 text-slate-100 transition hover:border-cyan-400 sm:flex-row sm:items-center sm:justify-between"
        >
          <div>
            <p className="flex items-center gap-2 font-mono text-xs uppercase tracking-widest text-cyan-300">
              <Gamepad2 className="h-4 w-4" aria-hidden /> Shadow Hunt
            </p>
            <h2 className="mt-1 text-2xl font-bold">Learn ASM by playing</h2>
            <p className="mt-1 max-w-2xl text-sm text-slate-300">
              Light up a fictional company&apos;s hidden servers, decide what&apos;s dangerous, and beat an attacker to
              the weak spots. {gameLevels.length} short levels. New to this? Guide me mode needs no commands. Know
              your tools? Type them yourself.
            </p>
          </div>
          <span className="inline-flex shrink-0 items-center gap-2 rounded-md bg-cyan-500 px-5 py-2.5 text-sm font-semibold text-slate-950 group-hover:bg-cyan-400">
            Play now <ArrowRight className="h-4 w-4" aria-hidden />
          </span>
        </Link>
      </section>

      {/* Featured labs */}
      <section>
        <div className="mb-4 flex items-baseline justify-between gap-4">
          <h2 className="text-xl font-semibold flex items-center gap-2">
            <FlaskConical className="h-5 w-5 text-[var(--primary)]" />
            Labs
          </h2>
          <Link
            href="/labs"
            className="inline-flex items-center text-sm text-[var(--primary)] hover:underline"
          >
            All {labs.length} labs <ArrowRight className="ml-1 h-3.5 w-3.5" />
          </Link>
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          {featuredLabs.map((lab) => (
            <Link key={lab.slug} href={`/labs/${lab.slug}`}>
              <Card className="group h-full transition-colors hover:border-[var(--primary)]">
                <CardContent className="flex h-full flex-col pt-6">
                  <div className="flex flex-wrap items-center gap-2">
                    <DifficultyBadge difficulty={lab.difficulty} />
                    <Badge variant="outline">
                      {lab.kind === "triage"
                        ? "Triage"
                        : lab.fictional
                          ? "Fictional replay"
                          : "Real incident"}
                    </Badge>
                  </div>
                  <h3 className="mt-3 font-semibold">{lab.title}</h3>
                  <p className="mt-1 flex-1 text-sm text-[var(--muted-foreground)]">
                    {lab.subtitle}
                  </p>
                  {lab.figure && (
                    <LabFigure figure={lab.figure} className="mt-3" />
                  )}
                  <div className="mt-4 flex items-center justify-between text-sm">
                    <span className="flex items-center gap-1 text-[var(--muted-foreground)]">
                      <Clock className="h-3.5 w-3.5" />
                      {lab.estimatedMinutes} min
                    </span>
                    <span className="inline-flex items-center text-[var(--primary)] group-hover:underline">
                      Start <ArrowRight className="ml-1 h-3.5 w-3.5" />
                    </span>
                  </div>
                </CardContent>
              </Card>
            </Link>
          ))}
        </div>
      </section>

      {/* Other ways in */}
      <section>
        <h2 className="text-xl font-semibold mb-4 flex items-center gap-2">
          <Target className="h-5 w-5 text-[var(--primary)]" />
          Other Ways In
        </h2>
        <div className="grid gap-4 sm:grid-cols-3">
          <Link href="/learn/module-1">
            <Card className="h-full border-l-4 border-l-[var(--beginner)] transition-colors hover:border-[var(--primary)]">
              <CardContent className="pt-6">
                <div className="flex items-center gap-2 mb-2">
                  <GraduationCap className="h-5 w-5 text-[var(--beginner)]" />
                  <h3 className="font-semibold">New to ASM?</h3>
                </div>
                <p className="text-sm text-[var(--muted-foreground)]">
                  Start with Module 1 and build your skills through a structured
                  12-module curriculum.
                </p>
                <span className="mt-3 inline-flex items-center text-sm text-[var(--primary)]">
                  Begin Learning <ArrowRight className="ml-1 h-3.5 w-3.5" />
                </span>
              </CardContent>
            </Card>
          </Link>
          <Link href="/commands">
            <Card className="h-full border-l-4 border-l-[var(--primary)] transition-colors hover:border-[var(--primary)]">
              <CardContent className="pt-6">
                <div className="flex items-center gap-2 mb-2">
                  <Terminal className="h-5 w-5 text-[var(--primary)]" />
                  <h3 className="font-semibold">Need a Command?</h3>
                </div>
                <p className="text-sm text-[var(--muted-foreground)]">
                  Searchable, filterable reference with {commands.length}+
                  commands across all major ASM tools.
                </p>
                <span className="mt-3 inline-flex items-center text-sm text-[var(--primary)]">
                  Browse Commands <ArrowRight className="ml-1 h-3.5 w-3.5" />
                </span>
              </CardContent>
            </Card>
          </Link>
          <Link href="/scenarios">
            <Card className="h-full border-l-4 border-l-[var(--advanced)] transition-colors hover:border-[var(--primary)]">
              <CardContent className="pt-6">
                <div className="flex items-center gap-2 mb-2">
                  <Shield className="h-5 w-5 text-[var(--advanced)]" />
                  <h3 className="font-semibold">Real-World Practice</h3>
                </div>
                <p className="text-sm text-[var(--muted-foreground)]">
                  Professional scenarios for incident response, compliance
                  audits, and bug bounties.
                </p>
                <span className="mt-3 inline-flex items-center text-sm text-[var(--primary)]">
                  View Scenarios <ArrowRight className="ml-1 h-3.5 w-3.5" />
                </span>
              </CardContent>
            </Card>
          </Link>
        </div>
      </section>

      <Separator />

      {/* Section Cards — Hierarchy */}
      <section>
        {/* Primary row */}
        <div className="grid gap-6 sm:grid-cols-2 mb-6">
          <Link href="/learn">
            <Card className="h-full group transition-colors hover:border-[var(--primary)]">
              <CardContent className="pt-6">
                <div className="flex items-center gap-3 mb-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-green-500/10">
                    <GraduationCap className="h-5 w-5 text-green-500" />
                  </div>
                  <div>
                    <h3 className="font-semibold text-lg">Learning Path</h3>
                    <p className="text-xs text-[var(--muted-foreground)]">
                      {modules.length} modules
                    </p>
                  </div>
                </div>
                <p className="text-sm text-[var(--muted-foreground)]">
                  Structured curriculum from beginner to advanced — fundamentals,
                  recon, cloud security, and more.
                </p>
                <span className="mt-4 inline-flex items-center text-sm text-[var(--primary)] group-hover:underline">
                  Explore <ArrowRight className="ml-1 h-4 w-4" />
                </span>
              </CardContent>
            </Card>
          </Link>
          <Link href="/commands">
            <Card className="h-full group transition-colors hover:border-[var(--primary)]">
              <CardContent className="pt-6">
                <div className="flex items-center gap-3 mb-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-blue-500/10">
                    <Terminal className="h-5 w-5 text-blue-500" />
                  </div>
                  <div>
                    <h3 className="font-semibold text-lg">Command Reference</h3>
                    <p className="text-xs text-[var(--muted-foreground)]">
                      {commands.length} commands
                    </p>
                  </div>
                </div>
                <p className="text-sm text-[var(--muted-foreground)]">
                  Searchable cheatsheet for every ASM tool — copy-paste ready
                  with syntax highlighting.
                </p>
                <span className="mt-4 inline-flex items-center text-sm text-[var(--primary)] group-hover:underline">
                  Explore <ArrowRight className="ml-1 h-4 w-4" />
                </span>
              </CardContent>
            </Card>
          </Link>
        </div>

        {/* Secondary row */}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[
            {
              title: "Tools",
              count: tools.length,
              desc: "Recon & cloud security tool docs",
              href: "/tools",
              icon: Wrench,
              color: "text-purple-500",
              bg: "bg-purple-500/10",
            },
            {
              title: "Workflows",
              count: workflows.length,
              desc: "Step-by-step ASM procedures",
              href: "/workflows",
              icon: GitBranch,
              color: "text-yellow-500",
              bg: "bg-yellow-500/10",
            },
            {
              title: "Scenarios",
              count: scenarios.length,
              desc: "Real-world command cards",
              href: "/scenarios",
              icon: Shield,
              color: "text-red-500",
              bg: "bg-red-500/10",
            },
            {
              title: "Case Studies",
              count: caseStudies.length,
              desc: "ASM implementations & outcomes",
              href: "/case-studies",
              icon: FileText,
              color: "text-orange-500",
              bg: "bg-orange-500/10",
            },
          ].map((section) => {
            const Icon = section.icon;
            return (
              <Link key={section.href} href={section.href}>
                <Card className="h-full group transition-colors hover:border-[var(--primary)]">
                  <CardContent className="pt-5 pb-4">
                    <div className="flex items-center gap-2 mb-2">
                      <div
                        className={`flex h-8 w-8 items-center justify-center rounded-md ${section.bg}`}
                      >
                        <Icon className={`h-4 w-4 ${section.color}`} />
                      </div>
                      <div>
                        <h3 className="font-medium text-sm">{section.title}</h3>
                        <p className="text-[11px] text-[var(--muted-foreground)]">
                          {section.count} items
                        </p>
                      </div>
                    </div>
                    <p className="text-xs text-[var(--muted-foreground)]">
                      {section.desc}
                    </p>
                  </CardContent>
                </Card>
              </Link>
            );
          })}
        </div>
      </section>

      {/* Conditional Progress + Bookmarks */}
      <ConditionalProgress
        catalog={catalog}
      />
      <ProgressBackup catalog={catalog} />
    </div>
  );
}
