import { getAllLabs, getLabBySlug } from "@/lib/content/loader";
import { labCard } from "@/lib/og/cards";

// One preview image per lab, at /og/labs/<slug>.png. See app/og/site.png for
// why these are .png route handlers rather than opengraph-image files.
export const dynamic = "force-static";
export const dynamicParams = false;

export async function generateStaticParams() {
  const labs = await getAllLabs();
  return labs.map((l) => ({ file: `${l.slug}.png` }));
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ file: string }> }
) {
  const { file } = await params;
  const lab = await getLabBySlug(file.replace(/\.png$/, ""));
  if (!lab) return new Response("Not found", { status: 404 });
  return labCard(lab);
}
