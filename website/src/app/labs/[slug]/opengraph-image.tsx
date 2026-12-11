import { getAllLabs, getLabBySlug } from "@/lib/content/loader";
import { OG_CONTENT_TYPE, OG_SIZE, labCard } from "@/lib/og/cards";

export const dynamic = "force-static";
export const alt = "An ASM Cheatsheet lab";
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

export async function generateStaticParams() {
  const labs = await getAllLabs();
  return labs.map((l) => ({ slug: l.slug }));
}

export default async function Image({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const lab = await getLabBySlug(slug);
  if (!lab) throw new Error(`No lab "${slug}" for its preview image`);
  return labCard(lab);
}
