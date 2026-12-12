import { describe, it, expect } from 'vitest';
import { extractGameLevels, extractGameWorlds } from '../../lib/content/game';
import { createShellState, runCommand } from '../../lib/game/shell';
import { applyEvents, levelStatus, newRun, raceState } from '../../lib/game/level';
import { isUnderRoot, roots } from '../../lib/game/world';
import type { ShellState } from '../../lib/game/shell';

const world = extractGameWorlds().find((w) => w.id === 'coralpoint')!;
const levels = extractGameLevels().filter((l) => l.world === 'coralpoint');
const C = 'coralpoint.example';
const T = 'tidewell.example';
const SUBS = ['www', 'app', 'pay', 'vpn', 'admin', 'promo', 'careers', 'help', 'cache', 'jump', 'sftp'].map((n) => `${n}.${T}`).join('\n');

function session(files: Record<string, string> = {}) {
  let state: ShellState = createShellState(world, null, files);
  return (cmd: string) => {
    const res = runCommand(world, state, cmd);
    state = res.state;
    return { ...res, out: res.lines.filter((l) => l.kind === 'out').map((l) => l.text), all: res.lines.map((l) => l.text) };
  };
}

describe('World 4: Coralpoint & Tidewell', () => {
  it('is the fourth world, with six levels numbered 19 to 24', () => {
    expect(world.order).toBe(4);
    expect(levels.map((l) => l.number)).toEqual([19, 20, 21, 22, 23, 24]);
  });

  it('owns two root domains', () => {
    expect(roots(world)).toEqual([C, T]);
    expect(isUnderRoot(world, `pay.${T}`)).toBe(true);
    expect(isUnderRoot(world, 'tidewell-promo.github.io')).toBe(false);
  });

  it('subfinder enumerates either root', () => {
    const sh = session();
    expect(sh(`subfinder -d ${C} -silent`).out).not.toContain(`pay.${T}`);
    expect(sh(`subfinder -d ${T} -silent`).out).toContain(`pay.${T}`);
  });

  it('tlsx -san reveals Tidewell names on a Coralpoint certificate', () => {
    const sh = session();
    const res = sh(`tlsx -u sso.${C} -san -resp-only -silent`);
    expect(res.out).toContain(`www.${T}`);
    expect(res.events).toContainEqual(expect.objectContaining({ type: 'discover', via: 'tls' }));
  });

  it('tlsx filters print only the hosts with that problem', () => {
    const sh = session();
    const out = sh(`subfinder -d ${T} -silent | tlsx -expired -self-signed -mismatched -silent`).out;
    expect(out).toContain(`pay.${T}:443 [expired]`);
    expect(out).toContain(`vpn.${T}:443 [self-signed]`);
    expect(out.join('\n')).not.toContain(`www.${T}`);
  });

  it('gau finds a host that only archives remember, and --blacklist drops images', () => {
    const sh = session();
    const res = sh(`gau --subs ${T} --blacklist png,jpg --o urls.txt`);
    expect(res.events).toContainEqual(expect.objectContaining({ type: 'discover', via: 'archive', hosts: expect.arrayContaining([`legacy-api.${T}`]) }));
    const urls = sh('cat urls.txt').out.join('\n');
    expect(urls).toContain('/v1/export');
    expect(urls).not.toContain('.png');
    expect(urls).not.toContain(`www.${C}`);
  });

  it('subzy flags only the dangling CNAMEs', () => {
    const sh = session({ 'subs.txt': SUBS });
    const out = sh('subzy run --targets subs.txt --hide_fails').out.join('\n');
    expect(out).toContain(`promo.${T}  [ GitHub Pages ]`);
    expect(out).toContain(`careers.${T}  [ Heroku ]`);
    expect(out).not.toContain(`help.${T}`);
  });

  it('naabu refuses to port-scan a CDN unless told to -exclude-cdn', () => {
    const sh = session();
    expect(sh(`naabu -host www.${T}`).events).toContainEqual(expect.objectContaining({ type: 'scope-block' }));
    const ec = sh(`naabu -host www.${T} -ec -silent`);
    expect(ec.out.every((l) => /:(80|443)$/.test(l))).toBe(true);
    expect(sh(`naabu -host cache.${T} -silent`).out).toEqual([`cache.${T}:6379`]);
  });

  it('Day One is lost if you dawdle', () => {
    const level = levels.find((l) => l.slug === 'day-one')!;
    let state: ShellState = createShellState(world, level.tools, level.files);
    let run = newRun(level);
    for (const cmd of ['ls', 'pwd', 'whoami', 'help']) {
      const res = runCommand(world, state, cmd);
      state = res.state;
      run = applyEvents(world, level, run, res.events, state).run;
    }
    expect(raceState(level, run)?.breached).toBe(`promo.${T}`);
    expect(levelStatus(level, run).lost).toBe(true);
  });
});
