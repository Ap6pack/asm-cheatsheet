import { notFound } from "next/navigation";
import { getGameLevelBySlug, getGameLevels, getGameWorlds } from "@/lib/content/loader";
import { LevelPlayer } from "@/components/game/level-player";

export async function generateStaticParams() {
  const levels = await getGameLevels();
  return levels.map((l) => ({ level: l.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ level: string }> }) {
  const { level: slug } = await params;
  const level = await getGameLevelBySlug(slug);
  if (!level) return {};
  return {
    title: `${level.title} - Shadow Hunt`,
    description: `Shadow Hunt level ${level.number}: ${level.tagline} An attack surface management game you play in the browser.`,
  };
}

export default async function LevelPage({ params }: { params: Promise<{ level: string }> }) {
  const { level: slug } = await params;
  const level = await getGameLevelBySlug(slug);
  if (!level) notFound();
  const world = (await getGameWorlds()).find((w) => w.id === level.world);
  if (!world) notFound();
  const levels = (await getGameLevels()).map((l) => ({ slug: l.slug, number: l.number, title: l.title, world: l.world }));
  return <LevelPlayer key={level.slug} level={level} world={world} levels={levels} />;
}
