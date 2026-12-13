import type { Achievement } from "@/lib/game/achievements";
import type { LevelRun, LevelStatus, RewardKind } from "@/lib/game/level";
import type { scoreRun } from "@/lib/game/scoring";
import { cn } from "@/lib/utils/cn";

export type EarnedBadge = Pick<Achievement, "id" | "icon" | "title" | "xp">;

const rewards: [RewardKind, string][] = [
  ["objective", "Objectives"],
  ["call", "Correct decisions"],
  ["asset", "New assets"],
  ["shadow", "Shadow assets"],
  ["combo", "First combo"],
  ["egg", "Easter eggs"],
];

interface Props {
  run: LevelRun;
  status: LevelStatus;
  score: ReturnType<typeof scoreRun>;
  previousXp: number;
  badges: EarnedBadge[];
}

export function ScoreBreakdown({ run, status, score, previousXp, badges }: Props) {
  const badgeXp = badges.reduce((sum, badge) => sum + badge.xp, 0);
  const improvement = Math.max(0, score.xp - previousXp);
  return (
    <section aria-label="Score breakdown" className="space-y-3 text-sm tabular-nums">
      {status.complete ? (
        <div className="rounded-lg border border-[var(--border)] p-4">
          <div className="flex items-center justify-between gap-3">
            <h3 className="font-semibold">Mastery</h3>
            <strong className="text-2xl">{score.mastery}%</strong>
          </div>
          <dl className="mt-3 space-y-2.5">
            {score.components.map(({ name, weight, earned, detail }) => (
              <div key={name} className="flex items-center justify-between gap-2">
                <dt>
                  {name}
                  <span className="ml-2 inline-block text-xs text-[var(--muted-foreground)]">{detail}</span>
                </dt>
                <dd className={cn("font-semibold", earned < weight && "text-amber-700 dark:text-amber-400")}>
                  {weight ? `${earned}/${weight}` : "N/A"}
                </dd>
              </div>
            ))}
          </dl>
          {score.possible < 100 && (
            <p className="mt-3 text-xs text-[var(--muted-foreground)]">
              This level has no decisions. Your {score.earned} of {score.possible} points count as {score.mastery}%.
            </p>
          )}
          {status.wrongCalls > 0 && (
            <p className="mt-3 font-medium">A wrong decision limits this run to one star.</p>
          )}
        </div>
      ) : (
        <p>
          {status.objectivesDone} objectives completed. Finish the level to save mastery and level XP.
        </p>
      )}

      {status.complete && (
        <details className="rounded-lg bg-[var(--background-elevated)] p-3">
          <summary className="cursor-pointer font-medium">
            {score.xp} level XP · {score.tier.title} ×{score.tier.percent / 100}
          </summary>
          <dl className="mt-2 space-y-1">
            {rewards.map(([key, name]) => run.xpByKind[key] ? (
              <div className="flex justify-between gap-2" key={key}>
                <dt>{name}</dt><dd>{run.xpByKind[key]}</dd>
              </div>
            ) : null)}
            <div className="flex justify-between gap-2 border-t border-[var(--border)] pt-1">
              <dt>Base XP</dt><dd>{run.xp}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt>Difficulty bonus</dt><dd>+{score.difficultyXp}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt>Star bonus</dt><dd>+{score.starXp}</dd>
            </div>
          </dl>
        </details>
      )}

      {badges.length > 0 && (
        <ul className="flex flex-wrap gap-2" aria-label="Badges earned">
          {badges.map((badge) => (
            <li key={badge.id} className="rounded-full border border-amber-400/60 bg-amber-400/10 px-3 py-1">
              <span aria-hidden>{badge.icon}</span> {badge.title} +{badge.xp} XP
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap items-center justify-between gap-1">
        <span className="text-[var(--muted-foreground)]">
          {previousXp > 0 && status.complete ? `Previous best ${previousXp} XP · ` : ""}
          +{improvement} level XP · +{badgeXp} badge XP
        </span>
        <strong>+{improvement + badgeXp} total XP</strong>
      </div>
    </section>
  );
}
