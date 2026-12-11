import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight, Eye, ShieldCheck, AlertTriangle } from "lucide-react";
import { getAllLabs, getLabBySlug } from "@/lib/content/loader";
import { ogImage, resultImagePath } from "@/lib/og/paths";
import { DifficultyBadge } from "@/components/content/difficulty-badge";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils/cn";
import {
  achievableResults,
  capitalize,
  hasChallenge,
  incidentName,
  isWin,
  slugToTier,
  tierToSlug,
} from "@/lib/share/result";

/**
 * Landing page for a shared Break the Chain result. One static page exists per
 * grade a lab can produce; its preview image is the share card. The page itself
 * says what was shared and sends the visitor into the lab.
 */

export async function generateStaticParams() {
  const labs = await getAllLabs();
  return labs.filter(hasChallenge).flatMap((lab) =>
    achievableResults(lab).map((r) => ({
      slug: lab.slug,
      tier: tierToSlug(r.tier),
    }))
  );
}

async function load(params: Promise<{ slug: string; tier: string }>) {
  const { slug, tier: tierSlug } = await params;
  const lab = await getLabBySlug(slug);
  const tier = slugToTier(tierSlug);
  if (!lab || !tier || !hasChallenge(lab)) return null;
  const result = achievableResults(lab).find((r) => r.tier === tier);
  return result ? { lab, result } : null;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string; tier: string }>;
}) {
  const found = await load(params);
  if (!found) return {};
  const { lab, result } = found;
  const title = `Grade ${result.tier} on ${lab.title}`;
  const image = ogImage(resultImagePath(lab.slug, result.tier), title);
  const description = isWin(result.tier)
    ? `Someone contained ${incidentName(lab)} at grade ${result.tier} in Break the Chain. Pick your own defences and see if you can match it.`
    : `${capitalize(incidentName(lab))} got past someone's defences in Break the Chain. Pick your own and see if you can stop it.`;
  const url = `/labs/${lab.slug}/result/${tierToSlug(result.tier)}`;
  return {
    title,
    description,
    // Thin share pages: keep them out of search results, but let links count.
    // No canonical link to the lab: LinkedIn follows it and would preview the
    // lab instead of the shared grade. og:url names this page itself.
    robots: { index: false, follow: true },
    openGraph: { title, description, type: "website", url, images: [image] },
    twitter: { card: "summary_large_image", title, description, images: [image] },
  };
}

const TIER_STYLES = {
  win: {
    ring: "border-green-500",
    text: "text-green-700 dark:text-green-400",
    bg: "bg-green-50 dark:bg-green-900/20",
  },
  B: {
    ring: "border-amber-500",
    text: "text-amber-700 dark:text-amber-400",
    bg: "bg-amber-50 dark:bg-amber-900/20",
  },
  C: {
    ring: "border-orange-500",
    text: "text-orange-700 dark:text-orange-400",
    bg: "bg-orange-50 dark:bg-orange-900/20",
  },
  F: {
    ring: "border-red-500",
    text: "text-red-700 dark:text-red-400",
    bg: "bg-red-50 dark:bg-red-900/20",
  },
} as const;

export default async function SharedResultPage({
  params,
}: {
  params: Promise<{ slug: string; tier: string }>;
}) {
  const found = await load(params);
  if (!found) notFound();
  const { lab, result } = found;
  const win = isWin(result.tier);
  const style = win
    ? TIER_STYLES.win
    : TIER_STYLES[result.tier as "B" | "C" | "F"];
  const budget = lab.defenderBudget ?? lab.controls?.length ?? 0;

  return (
    <div className="max-w-3xl space-y-8">
      <p className="text-sm font-medium uppercase tracking-wider text-[var(--primary)]">
        Break the Chain · shared result
      </p>

      <div className={cn("rounded-xl border p-6", style.ring, style.bg)}>
        <div className="flex flex-wrap items-center gap-4">
          <span
            className={cn(
              "flex h-16 w-16 items-center justify-center rounded-xl border-2 font-mono text-2xl font-bold",
              style.ring,
              style.text
            )}
          >
            {result.tier}
          </span>
          <div className="min-w-0 flex-1">
            <h1 className={cn("flex items-center gap-2 text-2xl font-bold", style.text)}>
              {win ? (
                <ShieldCheck className="h-6 w-6" />
              ) : (
                <AlertTriangle className="h-6 w-6" />
              )}
              {result.headline}
            </h1>
            <p className="mt-1 text-[var(--foreground)]">
              {win
                ? `Someone shared this result: they contained ${incidentName(lab)} with at most ${budget} defensive controls.`
                : `Someone shared this result: ${incidentName(lab)} got past the ${budget} defensive controls they picked.`}
            </p>
          </div>
        </div>
      </div>

      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <DifficultyBadge difficulty={lab.difficulty} />
          <Badge variant="outline">
            {lab.fictional ? "Fictional scenario" : "Real incident"}
          </Badge>
          <span className="text-sm text-[var(--muted-foreground)]">
            {lab.estimatedMinutes} min
          </span>
        </div>
        <h2 className="text-3xl font-bold">{lab.title}</h2>
        <p className="text-lg text-[var(--muted-foreground)]">{lab.subtitle}</p>
        <p className="text-[var(--muted-foreground)]">
          You get {budget} controls. Place them where you think they will stop
          the attack, then run the intrusion and see how far it gets.
        </p>
      </div>

      <div className="flex flex-wrap gap-3">
        <Link
          href={`/labs/${lab.slug}`}
          className="flex items-center gap-2 rounded-md bg-[var(--primary)] px-4 py-2 font-medium text-[var(--primary-foreground)] transition-opacity hover:opacity-90"
        >
          Try to break the chain
          <ArrowRight className="h-4 w-4" />
        </Link>
        <Link
          href="/labs"
          className="flex items-center gap-2 rounded-md border border-[var(--border)] px-4 py-2 font-medium transition-colors hover:border-[var(--primary)]"
        >
          <Eye className="h-4 w-4" />
          See all labs
        </Link>
      </div>
    </div>
  );
}
