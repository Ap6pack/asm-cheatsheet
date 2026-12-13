import { describe, it, expect } from 'vitest';
import { extractGameLevels, extractGameWorlds } from '../../lib/content/game';
import { createShellState, runCommand } from '../../lib/game/shell';
import { applyEvents, levelStatus, makeCall, newRun, raceState } from '../../lib/game/level';
import { scoreRun } from '../../lib/game/scoring';
import type { GameLevel } from '../../lib/game/types';

const worlds = extractGameWorlds();
const levels = extractGameLevels(worlds);

function play(level: GameLevel, commands: string[], answerCalls = true) {
  const world = worlds.find((w) => w.id === level.world)!;
  let shell = createShellState(world, level.tools, level.files, level.writable, level.startDay);
  let run = newRun(level);
  const outputs: string[][] = [];
  // Like a player, make each call as soon as its evidence is on the map.
  const callWhatWeCan = () => {
    for (const call of level.calls ?? []) {
      if (run.calls[call.host]) continue;
      const made = makeCall(level, run, call.host, call.verdict, shell);
      if (made) run = made.run;
    }
  };
  for (const cmd of commands) {
    const res = runCommand(world, shell, cmd);
    shell = res.state;
    outputs.push(res.lines.map((l) => l.text));
    run = applyEvents(world, level, run, res.events, shell).run;
    if (answerCalls) callWhatWeCan();
  }
  if (answerCalls) {
    for (const call of level.calls ?? []) {
      expect(run.calls[call.host], `call on ${call.host} should be available by the end of the solution`).toBeDefined();
    }
  }
  return { run, shell, outputs };
}

describe('Shadow Hunt content', () => {
  it('loads every world and level', () => {
    expect(worlds.map((w) => w.id)).toContain('bramblebean');
    expect(levels).toHaveLength(84);
  });

  for (const level of levels) {
    it(`level ${level.number} (${level.slug}) is winnable with three stars from its solution`, () => {
      const { run } = play(level, level.solution);
      const status = levelStatus(level, run);
      const missing = level.objectives.filter((o) => !run.completed.includes(o.id)).map((o) => o.id);
      expect(missing).toEqual([]);
      expect(status.complete).toBe(true);
      expect(status.stars).toBe(3);
      const result = scoreRun(level, run, status);
      expect(result.mastery).toBe(100);
      expect(Object.values(run.xpByKind).reduce((sum, value) => sum + value, 0)).toBe(run.xp);
      expect(result.xp).toBe(run.xp + result.difficultyXp + 75);
    });
  }

  it('the race is lost if you dawdle', () => {
    const race = levels.find((l) => l.race)!;
    const { run } = play(race, ['help', 'ls', 'whoami', 'pwd'], false);
    expect(raceState(race, run)?.breached).toBe('holiday.bramblebean.example');
    expect(levelStatus(race, run).lost).toBe(true);
  });

  it('subfinder finds 11 names but crt.sh also shows beanpay', () => {
    const level = levels[4];
    const { outputs } = play(level, [
      'subfinder -d bramblebean.example -silent | wc -l',
      `curl -s "https://crt.sh/?q=%.bramblebean.example&output=json" | jq -r '.[].name_value' | sort -u`,
    ], false);
    expect(outputs[0]).toEqual(['11']);
    expect(outputs[1]).toContain('beanpay.bramblebean.example');
    expect(outputs[1]).not.toContain('pumpkin.bramblebean.example');
  });
});
