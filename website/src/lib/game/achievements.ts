import { isShadow, type LevelRun, type LevelStatus } from "./level";
import type { GameLevel, GameWorld } from "./types";

/**
 * Badges. Each is checked after every command and call; earning one pays XP
 * once, ever. Kept small and specific so each one teaches or celebrates
 * something real.
 */

export interface AchievementContext {
  level: GameLevel;
  world: GameWorld;
  run: LevelRun;
  status: LevelStatus;
  /** Best stars per level slug, including this run if it's complete. */
  stars: Record<string, number>;
  /** Slugs of every level in this level's world. */
  worldLevels: string[];
  streak: number;
}

export interface Achievement {
  id: string;
  title: string;
  description: string;
  /** An emoji: decorative, so it's hidden from screen readers. */
  icon: string;
  xp: number;
  check: (c: AchievementContext) => boolean;
}

const D = "bramblebean.example";
const K = "kestrelfreight.example";
const called = (c: AchievementContext, host: string, verdict: "finding" | "fine", root = D) =>
  c.run.calls[`${host}.${root}`]?.verdict === verdict;
const won = (c: AchievementContext, slug: string) => c.level.slug === slug && c.status.complete;

export const ACHIEVEMENTS: Achievement[] = [
  { id: "first-light", title: "First Light", icon: "💡", xp: 15, description: "Finish Lights On.", check: (c) => won(c, "lights-on") },
  { id: "shadow-spotter", title: "Shadow Spotter", icon: "👀", xp: 15, description: "Reveal a host that isn't on the asset register.", check: (c) => c.run.revealed.some((h) => isShadow(c.world, h)) },
  { id: "pipeline-pro", title: "Pipeline Pro", icon: "🔗", xp: 15, description: "Pipe one ASM tool into another.", check: (c) => c.run.pipelines > 0 },
  { id: "rtfm", title: "RTFM", icon: "📖", xp: 10, description: "Read a tool's manual with man.", check: (c) => c.run.eggs.includes("rtfm") },
  { id: "bucket-list", title: "Bucket List", icon: "🪣", xp: 25, description: "Report a dangling S3 bucket before anyone claims it.", check: (c) => called(c, "holiday", "finding") },
  { id: "hostile-takeover", title: "Hostile Takeover", icon: "🏴‍☠️", xp: 25, description: "Spot a subdomain someone already took over.", check: (c) => called(c, "pumpkin", "finding") },
  { id: "scope-keeper", title: "Scope Keeper", icon: "🛡️", xp: 20, description: "Finish Knock Knock without one scope violation.", check: (c) => c.level.slug === "knock-knock" && c.status.complete && c.run.scopeBlocks.length === 0 },
  { id: "sharp-eye", title: "Sharp Eye", icon: "🎯", xp: 20, description: "Finish a level with every call right.", check: (c) => c.status.complete && (c.level.calls?.length ?? 0) > 0 && c.status.wrongCalls === 0 },
  { id: "under-par", title: "Under Par", icon: "⛳", xp: 20, description: "Earn three stars on any level.", check: (c) => c.status.stars === 3 },
  { id: "time-traveller", title: "Time Traveller", icon: "📜", xp: 25, description: "Find a host in certificate logs that subfinder missed.", check: (c) => c.run.ct.includes(`beanpay.${D}`) },
  { id: "nice-try", title: "Nice Try", icon: "🙅", xp: 10, description: "Try to become root.", check: (c) => c.run.eggs.includes("sudo") },
  { id: "caffeinated", title: "Caffeinated", icon: "☕", xp: 10, description: "Order the house special.", check: (c) => c.run.eggs.includes("coffee") },
  { id: "on-a-roll", title: "On a Roll", icon: "🔥", xp: 25, description: "Play three days in a row.", check: (c) => c.streak >= 3 },
  { id: "shadow-hunter", title: "Shadow Hunter", icon: "🌒", xp: 50, description: "Beat the attacker in Race the Shadow.", check: (c) => won(c, "race-the-shadow") },
  { id: "perfectionist", title: "Perfectionist", icon: "🌟", xp: 50, description: "Three stars on every level of a world.", check: (c) => c.worldLevels.every((s) => c.stars[s] === 3) },
  // World 2: Kestrel Freight.
  { id: "delta-hunter", title: "Delta Hunter", icon: "🆕", xp: 20, description: "Finish Night Shift: probe only what's new.", check: (c) => won(c, "night-shift") },
  { id: "signal-over-noise", title: "Signal over Noise", icon: "📶", xp: 20, description: "Save a findings file with no [info] noise in it.", check: (c) => won(c, "severity-matters") },
  { id: "kev-catcher", title: "KEV Catcher", icon: "🧯", xp: 25, description: "Report a bug from CISA's Known Exploited Vulnerabilities list.", check: (c) => ["wiki", "legacy-vpn", "kb-old"].some((h) => called(c, h, "finding", K)) },
  { id: "off-the-map", title: "Off the Map", icon: "🗺️", xp: 25, description: "Find a host by its address alone (reverse DNS).", check: (c) => c.run.ptr.length > 0 },
  { id: "receipts", title: "Receipts", icon: "🧾", xp: 20, description: "Fetch the exact file a scanner flagged, to prove it.", check: (c) => c.run.fetched.length > 0 },
  { id: "wildcard-tamer", title: "Wildcard Tamer", icon: "🃏", xp: 20, description: "Catch wildcard DNS answering for a name that doesn't exist.", check: (c) => c.run.wildcard },
  { id: "spray-stopper", title: "Spray Stopper", icon: "☂️", xp: 50, description: "Beat the botnet in Spray Night.", check: (c) => won(c, "spray-night") },
];

export function achievement(id: string): Achievement | undefined {
  return ACHIEVEMENTS.find((a) => a.id === id);
}
