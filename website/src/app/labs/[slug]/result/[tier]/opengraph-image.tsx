import { getAllLabs, getLabBySlug } from "@/lib/content/loader";
import { OG_CONTENT_TYPE, OG_SIZE, resultCard } from "@/lib/og/cards";
import {
  achievableResults,
  hasChallenge,
  slugToTier,
  tierToSlug,
} from "@/lib/share/result";

export const dynamic = "force-static";
export const alt = "A shared Break the Chain result";
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

export async function generateStaticParams() {
  const labs = await getAllLabs();
  return labs.filter(hasChallenge).flatMap((lab) =>
    achievableResults(lab).map((r) => ({
      slug: lab.slug,
      tier: tierToSlug(r.tier),
    }))
  );
}

export default async function Image({
  params,
}: {
  params: Promise<{ slug: string; tier: string }>;
}) {
  const { slug, tier: tierSlug } = await params;
  const lab = await getLabBySlug(slug);
  const tier = slugToTier(tierSlug);
  const result =
    lab && tier && hasChallenge(lab)
      ? achievableResults(lab).find((r) => r.tier === tier)
      : undefined;
  if (!lab || !result) {
    throw new Error(`No result "${tierSlug}" for lab "${slug}"`);
  }
  return resultCard({
    labTitle: lab.title,
    tier: result.tier,
    headline: result.headline,
  });
}
