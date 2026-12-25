import { describe, it, expect } from 'vitest';
import { extractGameLevels, extractGameWorlds } from '../../lib/content/game';
import { createShellState, runCommand } from '../../lib/game/shell';
import { applyEvents, levelStatus, makeCall, newRun } from '../../lib/game/level';
import { decisionTip, nextMove, type GuideMove } from '../../lib/game/guide';
import type { GameLevel } from '../../lib/game/types';

const worlds = extractGameWorlds();
const levels = extractGameLevels(worlds);

/** Follow the guide to the end, after running any commands of the player's own. */
function follow(level: GameLevel, typed: string[] = []) {
  const world = worlds.find((w) => w.id === level.world)!;
  let shell = createShellState(world, level.tools, level.files, level.writable, level.startDay);
  let run = newRun(level);
  const moves: GuideMove[] = [];
  const exec = (command: string) => {
    const res = runCommand(world, shell, command);
    shell = res.state;
    run = applyEvents(world, level, run, res.events, shell).run;
  };
  typed.forEach(exec);
  for (let i = 0; i < 40; i++) {
    const status = levelStatus(level, run);
    if (status.complete || status.lost) break;
    const move = nextMove(world, level, shell, run);
    if (!move) break;
    moves.push(move);
    if (move.kind === 'command') exec(move.command);
    else run = makeCall(level, run, move.host, level.calls!.find((c) => c.host === move.host)!.verdict, shell)!.run;
  }
  return { moves, status: levelStatus(level, run) };
}

describe('Guide me', () => {
  it.each(levels.map((l) => [l.number, l.slug, l] as const))('level %i (%s) can be won with three stars', (_n, _slug, level) => {
    const { moves, status } = follow(level);
    expect(status).toMatchObject({ complete: true, stars: 3 });
    for (const move of moves) {
      if (move.kind !== 'command' || move.options.length === 0) continue;
      expect(move.options).toHaveLength(3);
      expect(move.options.filter((o) => o.correct).map((o) => o.tool)).toEqual([move.tool]);
      expect(new Set(move.options.map((o) => o.label)).size).toBe(3);
    }
  });

  it('keeps the useful half of a decision hint', () => {
    expect(decisionTip('Click each probed host. Debug pages are a tell-tale sign.')).toBe('Debug pages are a tell-tale sign.');
    expect(decisionTip('Make each call as soon as its button appears.')).toBeUndefined();
    expect(decisionTip(undefined)).toBeUndefined();
  });

  it('skips a step the player already did their own way', () => {
    const { moves, status } = follow(levels[0], ['subfinder -d bramblebean.example -silent > subs.txt']);
    expect(moves.map((m) => m.kind === 'command' && m.command)).toEqual(['cat asset-register.csv']);
    expect(status.complete).toBe(true);
  });

  it('recovers when the player breaks a finished step', () => {
    const { status } = follow(levels[0], ['subfinder -d bramblebean.example -silent -o subs.txt', 'rm subs.txt']);
    expect(status.complete).toBe(true);
  });

  it('asks for a decision before the next command', () => {
    const { moves } = follow(levels[1]);
    expect(moves[0].kind).toBe('command');
    expect(moves[1].kind).toBe('call');
  });

  it("doesn't ask which tool to use twice in a row", () => {
    const kubectl = follow(levels.find((l) => l.slug === 'read-the-secrets')!).moves.filter((m) => m.kind === 'command');
    expect(kubectl.map((m) => m.options.length)).toEqual([3, 0]);
  });
});
