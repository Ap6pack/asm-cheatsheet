import { getGameLevels, getGameWorlds } from "@/lib/content/loader";
import { Campaign } from "@/components/game/campaign";

export const metadata = {
  title: "Shadow Hunt - Learn ASM by Playing",
  description:
    "A browser game about attack surface management: pick your moves with a guide or type real recon commands, light up a fictional company's hidden assets, and beat an attacker to them.",
};

export default async function PlayPage() {
  const levels = await getGameLevels();
  const worlds = await getGameWorlds();
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold">Shadow Hunt</h1>
        <p className="mt-2 max-w-2xl text-[var(--muted-foreground)]">
          Map a company&apos;s attack surface, decide what&apos;s dangerous, and beat an attacker to the weak spots.
          You don&apos;t need to know any commands: choose <strong>Guide me</strong> and pick each move from a few
          choices, or choose <strong>I&apos;ll type</strong> and use the same tools analysts do. It all runs in your
          browser against fictional companies, so nothing real is touched.
        </p>
      </div>
      <Campaign
        worlds={worlds.map((w) => ({ id: w.id, order: w.order, name: w.name, tagline: w.tagline }))}
        levels={levels.map((l) => ({
          slug: l.slug,
          number: l.number,
          title: l.title,
          tagline: l.tagline,
          par: l.par,
          decisions: l.calls?.length ?? 0,
          unlocks: l.unlocks ?? [],
          race: !!l.race,
          world: l.world,
        }))}
      />
    </div>
  );
}
