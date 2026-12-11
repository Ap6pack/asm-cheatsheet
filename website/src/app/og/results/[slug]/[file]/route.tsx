import { getAllLabs, getLabBySlug } from "@/lib/content/loader";
import { resultCard } from "@/lib/og/cards";
import {
  achievableResults,
  hasChallenge,
  slugToTier,
  tierToSlug,
} from "@/lib/share/result";

// One preview image per grade a lab can produce, at
// /og/results/<slug>/<grade>.png. See app/og/site.png for why these are .png
// route handlers rather than opengraph-image files.
export const dynamic = "force-static";
export const dynamicParams = false;

export async function generateStaticParams() {
  const labs = await getAllLabs();
  return labs.filter(hasChallenge).flatMap((lab) =>
    achievableResults(lab).map((r) => ({
      slug: lab.slug,
      file: `${tierToSlug(r.tier)}.png`,
    }))
  );
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ slug: string; file: string }> }
) {
  const { slug, file } = await params;
  const lab = await getLabBySlug(slug);
  const tier = slugToTier(file.replace(/\.png$/, ""));
  const result =
    lab && tier && hasChallenge(lab)
      ? achievableResults(lab).find((r) => r.tier === tier)
      : undefined;
  if (!lab || !result) return new Response("Not found", { status: 404 });
  return resultCard({
    labTitle: lab.title,
    tier: result.tier,
    headline: result.headline,
  });
}
