import { getGameLevels, getGameWorlds } from "@/lib/content/loader";
import { Campaign } from "@/components/game/campaign";

export const metadata = {
  title: "Shadow Hunt - Learn ASM by Playing",
  description:
    "A browser game about attack surface management: type real recon commands into a simulated terminal, light up a fictional company's hidden assets, and beat an attacker to them.",
};

export default async function PlayPage() {
  const levels = await getGameLevels();
  const worlds = await getGameWorlds();
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold">Shadow Hunt</h1>
        <p className="mt-2 max-w-2xl text-[var(--muted-foreground)]">
          Map a company&apos;s attack surface by typing the same commands analysts use: subfinder, httpx, dig, nmap,
          crt.sh, and later nuclei, anew, asnmap, mapcidr, alterx, katana, trufflehog, cdncheck, tlsx, gau, subzy, naabu, cloud_enum, uncover, ffuf, cloudlist, bbot, notify, crontab, dnsrecon, theHarvester, testssl.sh, shodan, whois, subjs, apkleaks, zizmor, npm, kubectl, crane and jwt. Every host you find lights up the map. Earn XP, stars and badges, collect tools, and finish by racing an
          attacker to the weak spots. It all runs in your browser against a fictional company, so nothing real is touched.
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
