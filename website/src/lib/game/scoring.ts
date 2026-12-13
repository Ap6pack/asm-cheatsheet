import { XP, type LevelRun, type LevelStatus } from "./level";
import type { GameLevel } from "./types";

type Challenge = { par: number; race: boolean; decisions: number };

// Use authored properties so a level keeps its difficulty if the campaign is reordered.
export function difficulty({ par, race, decisions }: Challenge) {
  if (race) return { title: "Boss", percent: 130 };
  if (decisions >= 3 || par >= 4) return { title: "Advanced", percent: 115 };
  return { title: "Standard", percent: 100 };
}

export const WORLD_MASTERY_XP = 50;
export type CampaignEntry = Pick<GameLevel, "world" | "slug">;

/** Derive badges from best stars. Existing saves and restored backups qualify too. */
export function masteredWorlds(
  levels: CampaignEntry[],
  records: Record<string, { stars: number }>
) {
  const perfect = new Set(levels.map((level) => level.world));
  for (const level of levels) {
    if (records[level.slug]?.stars !== 3) perfect.delete(level.world);
  }
  return perfect;
}

export function scoreRun(level: GameLevel, run: LevelRun, status: LevelStatus) {
  const decisions = level.calls?.length ?? 0;
  const correct = decisions - status.wrongCalls;
  const tier = difficulty({ par: level.par, race: !!level.race, decisions });
  // Multiply base XP only, rounding once. Badges and stars are flat awards.
  const adjusted = Math.round(run.xp * tier.percent / 100);
  const starXp = status.stars * XP.starBonus;
  const xp = status.complete ? adjusted + starXp : 0;

  // Mastery is a measure of a finished run. Never award points for missing
  // decisions, or report mastery on an abandoned or lost run.
  const components = status.complete ? [
    {
      name: "Decision accuracy",
      detail: decisions ? `${correct}/${decisions} correct` : "No decisions",
      earned: decisions ? Math.round(35 * correct / decisions) : 0,
      weight: decisions ? 35 : 0,
    },
    {
      name: "Objectives",
      detail: `${status.objectivesDone}/${level.objectives.length} complete`,
      earned: 30, // Completion requires every objective.
      weight: 30,
    },
    {
      name: "Scope compliance",
      detail: run.scopeBlocks.length ? "Outside scope" : "In scope",
      earned: run.scopeBlocks.length ? 0 : 20,
      weight: 20,
    },
    {
      name: "Efficiency",
      detail: `${run.commandCount} commands · par ${level.par}`,
      earned: run.commandCount <= level.par ? 15 : Math.floor(15 * level.par / run.commandCount),
      weight: 15,
    },
  ] : [];
  const earned = components.reduce((sum, row) => sum + row.earned, 0);
  const possible = components.reduce((sum, row) => sum + row.weight, 0);
  const mastery = possible ? Math.round(100 * earned / possible) : undefined;
  return { tier, components, earned, possible, mastery, xp, starXp, difficultyXp: adjusted - run.xp };
}
