"use client";

import Link from "next/link";
import { Lock, Play, Star, Flame } from "lucide-react";
import { cn } from "@/lib/utils/cn";
import { useGameStore, totalXp, useHydration } from "@/lib/stores";
import { rankFor, RANKS } from "@/lib/game/level";
import { activeStreak } from "@/lib/stores/game-store";
import { difficulty, masteredWorlds, WORLD_MASTERY_XP } from "@/lib/game/scoring";
import { ACHIEVEMENTS } from "@/lib/game/achievements";
import { TOOL_CATALOG } from "@/lib/game/tools/catalog";
import { ToolCardView } from "./tool-card";

export interface CampaignLevel {
  slug: string;
  number: number;
  title: string;
  tagline: string;
  par: number;
  decisions: number;
  unlocks: string[];
  race: boolean;
  world: string;
}

export interface CampaignWorld {
  id: string;
  order: number;
  name: string;
  tagline: string;
}

/** The hub: rank, each world's level path, your tool collection and badges. */
export function Campaign({ worlds, levels }: { worlds: CampaignWorld[]; levels: CampaignLevel[] }) {
  const hydrated = useHydration();
  const store = useGameStore();
  const xp = hydrated ? totalXp(store, levels) : 0;
  const mastered = masteredWorlds(levels, hydrated ? store.levels : {});
  const badges = ACHIEVEMENTS.map((badge) => ({
    ...badge, earned: hydrated && !!store.achievements[badge.id],
  }));
  const worldBadges = worlds.map((world) => ({
    id: `mastery-${world.id}`, icon: "🏅", title: `${world.name} mastery`,
    description: `Earn three stars on every level of World ${world.order}.`,
    xp: WORLD_MASTERY_XP, earned: mastered.has(world.id),
  }));
  const collection = [...badges, ...worldBadges];
  const rank = rankFor(xp);
  const done = (slug: string) => hydrated && !!store.levels[slug];
  const isOpen = (i: number) => i === 0 || done(levels[i - 1].slug);
  const unlockedTools = new Set(levels.filter((_, i) => isOpen(i)).flatMap((l) => l.unlocks));
  const totalStars = hydrated ? Object.values(store.levels).reduce((s, l) => s + l.stars, 0) : 0;
  const nextLevel = levels.find((l) => !done(l.slug));

  return (
    <div className="space-y-8">
      {/* Player card */}
      <section className="grid gap-4 rounded-xl border border-[var(--border)] bg-gradient-to-br from-slate-900 via-slate-950 to-cyan-950 p-5 text-slate-100 md:grid-cols-[1fr_auto]">
        <div>
          <p className="text-xs uppercase tracking-widest text-cyan-300">Your rank</p>
          <p className="text-2xl font-bold">{hydrated ? rank.title : "…"}</p>
          <div className="mt-2 h-2.5 max-w-md overflow-hidden rounded-full bg-slate-800" role="progressbar" aria-label="XP towards next rank" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(rank.progress * 100)}>
            <div className="h-full rounded-full bg-gradient-to-r from-cyan-500 to-emerald-400" style={{ width: `${rank.progress * 100}%` }} />
          </div>
          <p className="mt-1 text-sm text-slate-400">
            {xp} XP{rank.next ? ` · ${rank.next.xp - xp} to ${rank.next.title}` : " · top rank reached"}
          </p>
          <p className="mt-1 text-xs text-slate-500">Ranks: {RANKS.map((r) => r.title).join(" → ")}</p>
        </div>
        <div className="flex flex-wrap items-center gap-6 text-center">
          <div>
            <p className="flex items-center justify-center gap-1 text-2xl font-bold">
              <Star className="h-5 w-5 fill-amber-400 text-amber-400" aria-hidden /> {totalStars}
            </p>
            <p className="text-xs text-slate-400">of {levels.length * 3} stars</p>
          </div>
          <div>
            <p className="flex items-center justify-center gap-1 text-2xl font-bold">
              <Flame className="h-5 w-5 text-orange-400" aria-hidden /> {hydrated ? activeStreak(store.streak) : 0}
            </p>
            <p className="text-xs text-slate-400">day streak</p>
          </div>
          {nextLevel && (
            <Link
              href={`/play/${nextLevel.slug}`}
              className="inline-flex items-center gap-2 rounded-lg bg-cyan-500 px-4 py-2 font-semibold text-slate-950 hover:bg-cyan-400"
            >
              <Play className="h-4 w-4" aria-hidden /> {done(levels[0].slug) ? "Continue" : "Start"}
            </Link>
          )}
        </div>
      </section>

      <details className="rounded-lg border border-[var(--border)] px-4 py-3 text-sm">
        <summary className="cursor-pointer font-semibold">How scoring works</summary>
        <div className="mt-3 max-w-3xl space-y-2">
          <p>
            <strong>Mastery</strong> awards up to 35 points for correct decisions, 30 for objectives,
            20 for staying in scope and 15 for efficiency. Levels without decisions use the
            remaining 65 points, scaled to 100%. Going over par reduces efficiency in proportion
            to the extra commands.
          </p>
          <p>
            <strong>Stars</strong> reward completion, a clean run and finishing within par.
            One wrong decision caps the run at one star. Each star adds 25 XP.
          </p>
          <p>
            <strong>XP</strong> counts your best score per level plus one-time badges.
            Advanced levels (at least three decisions or a par of four or more) multiply base XP
            by 1.15. Boss levels use 1.30 instead. Star and badge XP stay fixed.
          </p>
          <p>
            <strong>Streaks</strong> count consecutive UTC days with a completed level, including
            replays. Earn badges at 3, 7 and 30 days. A perfect world earns its own +{WORLD_MASTERY_XP} XP badge.
          </p>
        </div>
      </details>

      {/* Level paths, one per world */}
      {worlds.map((w) => {
        const inWorld = levels.filter((l) => l.world === w.id);
        const worldOpen = inWorld.length > 0 && isOpen(levels.indexOf(inWorld[0]));
        const worldStars = hydrated ? inWorld.reduce((sum, l) => sum + (store.levels[l.slug]?.stars ?? 0), 0) : 0;
        return (
          <section key={w.id} aria-labelledby={`world-${w.id}`}>
            <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <h2 id={`world-${w.id}`} className="flex items-center gap-2 text-xl font-semibold">
                  {!worldOpen && <Lock className="h-4 w-4" aria-label="Locked" />}
                  World {w.order}: {w.name}
                </h2>
                <p className="text-sm text-[var(--muted-foreground)]">{w.tagline}</p>
              </div>
              <p className="text-sm text-[var(--muted-foreground)]">
                <Star className="mr-1 inline h-4 w-4 fill-amber-400 text-amber-400" aria-hidden />
                {worldStars}/{inWorld.length * 3} stars
                {mastered.has(w.id) && <span className="ml-2 font-semibold">🏅 World mastered</span>}
              </p>
            </div>
            <ol className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {inWorld.map((l) => {
                const i = levels.indexOf(l);
                const record = hydrated ? store.levels[l.slug] : undefined;
                const open = isOpen(i);
                const tier = difficulty(l);
                const body = (
                  <>
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold uppercase tracking-wide text-[var(--muted-foreground)]">
                        Level {l.number}
                        · {tier.title} ×{tier.percent / 100}
                      </span>
                      <span className="flex" aria-label={`${record?.stars ?? 0} of 3 stars`}>
                        {[0, 1, 2].map((s) => (
                          <Star key={s} aria-hidden className={cn("h-4 w-4", s < (record?.stars ?? 0) ? "fill-amber-400 text-amber-400" : "text-slate-400/50")} />
                        ))}
                      </span>
                    </div>
                    <h3 className="mt-1 flex items-center gap-2 text-lg font-bold">
                      {!open && <Lock className="h-4 w-4" aria-label="Locked" />}
                      {l.title}
                    </h3>
                    <p className="text-sm text-[var(--muted-foreground)]">{l.tagline}</p>
                    <p className="mt-2 text-xs text-[var(--muted-foreground)]">
                      {l.unlocks.length > 0 && <>Unlocks <span className="font-mono">{l.unlocks.join(", ")}</span> · </>}
                      Par {l.par}
                      {record && <> · Best {record.commands} commands</>}
                    </p>
                    {record && (
                      <p className="mt-2 text-sm font-medium tabular-nums">
                        {record.mastery === undefined ? "Replay to measure mastery" : `Best mastery ${record.mastery}%`}
                        {" "}· {record.xp} XP
                      </p>
                    )}
                  </>
                );
                return (
                  <li key={l.slug}>
                    {open ? (
                      <Link
                        href={`/play/${l.slug}`}
                        className={cn(
                          "block h-full rounded-xl border p-4 transition hover:-translate-y-0.5 hover:border-[var(--primary)] hover:shadow-md",
                          l.race ? "border-red-500/40 bg-red-500/5" : "border-[var(--border)] bg-[var(--background-card)]",
                          nextLevel?.slug === l.slug && "ring-2 ring-[var(--primary)]"
                        )}
                      >
                        {body}
                      </Link>
                    ) : (
                      <div className="h-full rounded-xl border border-dashed border-[var(--border)] p-4 opacity-60">{body}</div>
                    )}
                  </li>
                );
              })}
            </ol>
          </section>
        );
      })}

      {/* Tool collection */}
      <section aria-labelledby="tools-heading">
        <h2 id="tools-heading" className="mb-1 text-xl font-semibold">
          Tool collection
        </h2>
        <p className="mb-3 text-sm text-[var(--muted-foreground)]">Each level adds a card. Passive tools never touch the target; active ones do, so they need scope.</p>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {TOOL_CATALOG.filter((t) => !t.basic).map((t) => (
            <ToolCardView key={t.name} card={t} locked={!hydrated || !unlockedTools.has(t.name)} />
          ))}
        </div>
      </section>

      {/* Badges */}
      <section aria-labelledby="badges-heading">
        <h2 id="badges-heading" className="mb-3 text-xl font-semibold">
          Badges {collection.filter((badge) => badge.earned).length}/{collection.length}
        </h2>
        <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {collection.map((a) => {
            const earned = a.earned;
            return (
              <li
                key={a.id}
                className={cn(
                  "flex items-center gap-3 rounded-lg border p-3",
                  earned ? "border-amber-400/50 bg-amber-400/10" : "border-[var(--border)] opacity-60"
                )}
              >
                <span className={cn("text-2xl", !earned && "grayscale")} aria-hidden>
                  {a.icon}
                </span>
                <div className="min-w-0">
                  <p className="font-semibold">
                    {a.title} <span className="font-mono text-xs text-amber-500">+{a.xp}</span>
                    <span className="sr-only">{earned ? " (earned)" : " (not earned yet)"}</span>
                  </p>
                  <p className="text-xs text-[var(--muted-foreground)]">{a.description}</p>
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      {hydrated && Object.keys(store.levels).length > 0 && (
        <p className="text-center text-xs text-[var(--muted-foreground)]">
          Progress is saved in this browser only.{" "}
          <button
            type="button"
            className="underline hover:text-[var(--foreground)]"
            onClick={() => {
              if (window.confirm("Reset all Shadow Hunt progress: XP, stars and badges?")) store.reset();
            }}
          >
            Reset progress
          </button>
        </p>
      )}
    </div>
  );
}
