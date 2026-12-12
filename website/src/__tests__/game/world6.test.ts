import { describe, it, expect } from 'vitest';
import { extractGameLevels, extractGameWorlds } from '../../lib/content/game';
import { createShellState, runCommand } from '../../lib/game/shell';
import { applyEvents, levelStatus, newRun, raceState } from '../../lib/game/level';
import { dayView, findHost } from '../../lib/game/world';
import { cronCommand } from '../../lib/game/tools/automation';
import type { ShellState } from '../../lib/game/shell';
import type { GameLevel } from '../../lib/game/types';

const world = extractGameWorlds().find((w) => w.id === 'ashgrove')!;
const levels = extractGameLevels().filter((l) => l.world === 'ashgrove');
const R = 'ashgrove.example';
const lvl = (slug: string) => levels.find((l) => l.slug === slug)!;

function session(level?: GameLevel) {
  let state: ShellState = level
    ? createShellState(world, null, level.files, level.writable, level.startDay)
    : createShellState(world, null, { 'known.txt': '' }, ['known.txt']);
  let run = level ? newRun(level) : null;
  const exec = (cmd: string) => {
    const res = runCommand(world, state, cmd);
    state = res.state;
    if (level && run) run = applyEvents(world, level, run, res.events, res.state).run;
    return { ...res, out: res.lines.filter((l) => l.kind === 'out').map((l) => l.text), all: res.lines.map((l) => l.text) };
  };
  return { exec, state: () => state, run: () => run! };
}

describe('World 6: Ashgrove Credit Union', () => {
  it('is the sixth world, five days long, with levels 31 to 36', () => {
    expect(world.order).toBe(6);
    expect(world.days).toBe(5);
    expect(levels.map((l) => l.number)).toEqual([31, 32, 33, 34, 35, 36]);
  });

  it('dayView adds, removes and changes hosts by day', () => {
    expect(findHost(dayView(world, 0), `promo-2027.${R}`)).toBeUndefined();
    expect(findHost(dayView(world, 1), `promo-2027.${R}`)).toBeDefined();
    expect(findHost(dayView(world, 4), `uat-online.${R}`)).toBeDefined();
    expect(findHost(dayView(world, 5), `uat-online.${R}`)).toBeUndefined();
    expect(findHost(dayView(world, 3), `files.${R}`)!.http!.title).not.toContain('Index of');
    expect(findHost(dayView(world, 4), `files.${R}`)!.http!.title).toContain('Index of /statements');
    expect(dayView(world, 2)).toBe(dayView(world, 2));
  });

  it('bbot passive misses jenkins; the full scan brute-forces it', () => {
    const s = session();
    const passive = s.exec(`bbot -t ${R} -p subdomain-enum -rf passive -y -s`).out.join('\n');
    expect(passive).toContain(`www.${R}`);
    expect(passive).not.toContain(`jenkins.${R}`);
    const full = s.exec(`bbot -t ${R} -p subdomain-enum -y -s | grep DNS_NAME | cut -f2`).out;
    expect(full).toContain(`jenkins.${R}`);
  });

  it('sleep moves the clock one morning at a time and stops at the last day', () => {
    const s = session();
    expect(s.exec('sleep 1h').state.day).toBe(0);
    s.exec('sleep 1d');
    expect(s.state().day).toBe(1);
    expect(s.exec('subfinder -d ashgrove.example -silent').out).toContain(`promo-2027.${R}`);
    s.exec('sleep 10d');
    expect(s.state().day).toBe(5);
  });

  it('parses cron lines and rejects bad ones', () => {
    expect(cronCommand('0 6 * * * bash pipeline.sh')).toBe('bash pipeline.sh');
    expect(cronCommand('@daily ./watch.sh')).toBe('./watch.sh');
    expect(cronCommand('bash pipeline.sh')).toBeNull();
    const s = session();
    expect(s.exec('crontab -l').all.join('\n')).toContain('no crontab');
    expect(s.exec('echo "nonsense" | crontab -').exitCode).not.toBe(0);
  });

  it('notify alerts only on what anew lets through', () => {
    const s = session(lvl('ping-me'));
    s.exec(`subfinder -d ${R} -silent | anew known.txt | notify -silent`);
    expect(s.run().alerts).toHaveLength(0);
    s.exec('sleep 1d');
    s.exec(`subfinder -d ${R} -silent | anew known.txt | notify -silent`);
    expect(s.run().alerts).toEqual([[`promo-2027.${R}`]]);
  });

  it('a scheduled script runs overnight and its alert counts', () => {
    const level = lvl('set-and-forget');
    const s = session(level);
    s.exec('echo "0 6 * * * bash pipeline.sh" | crontab -');
    s.exec('sleep 1d');
    expect(s.run().alerts.flat().join('\n')).toContain(`grafana.${R}`);
    expect(levelStatus(level, s.run()).objectivesDone).toBe(3);
  });

  it('state tracking catches a changed page that name tracking misses', () => {
    const s = session(lvl('spot-the-difference'));
    s.exec('sleep 1d');
    s.exec(`subfinder -d ${R} -silent | anew known.txt | notify -silent`);
    expect(s.run().alerts).toHaveLength(0);
    s.exec(`subfinder -d ${R} -silent | httpx -silent -sc -title | anew web-state.txt | notify -silent`);
    expect(s.run().alerts.flat().join('\n')).toContain('Index of /statements');
  });

  it('the attacker in On Call moves by day, not by command', () => {
    const level = lvl('on-call');
    const s = session(level);
    for (let i = 0; i < 10; i++) s.exec('ls');
    expect(raceState(level, s.run())!.done).toBe(0);
    s.exec('sleep 1d');
    s.exec('sleep 1d');
    s.exec('sleep 1d');
    const race = raceState(level, s.run())!;
    expect(race.breached).toBe(`uat-online.${R}`);
  });
});
