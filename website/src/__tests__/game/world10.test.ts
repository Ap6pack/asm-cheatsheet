import { describe, it, expect } from 'vitest';
import { extractGameLevels, extractGameWorlds, validateWorld } from '../../lib/content/game';
import { createShellState, runCommand } from '../../lib/game/shell';
import { applyEvents, callAvailable, isShadow, newRun } from '../../lib/game/level';
import type { ShellState } from '../../lib/game/shell';
import type { GameLevel } from '../../lib/game/types';

const world = extractGameWorlds().find((w) => w.id === 'lanternfield')!;
const levels = extractGameLevels().filter((l) => l.world === 'lanternfield');
const lvl = (slug: string) => levels.find((l) => l.slug === slug)!;
const R = 'lanternfield.example';

function session(level?: GameLevel, day = level?.startDay ?? 0) {
  let state: ShellState = createShellState(world, null, level?.files ?? {}, level?.writable ?? [], day);
  let run = level ? newRun(level) : null;
  const exec = (cmd: string) => {
    const res = runCommand(world, state, cmd);
    state = res.state;
    if (level && run) run = applyEvents(world, level, run, res.events, res.state).run;
    return { ...res, out: res.lines.filter((l) => l.kind === 'out').map((l) => l.text), all: res.lines.map((l) => l.text).join('\n') };
  };
  return { exec, run: () => run! };
}

describe('World 10: Lanternfield Tickets', () => {
  it('is the tenth world, with levels 55 to 60', () => {
    expect(world.order).toBe(10);
    expect(levels.map((l) => l.number)).toEqual([55, 56, 57, 58, 59, 60]);
  });

  it('subjs lists every script a page loads, first- and third-party, and maps the third parties', () => {
    const s = session();
    const res = s.exec(`echo https://pay.${R} | subjs`);
    expect(res.out).toEqual([
      `https://pay.${R}/assets/checkout.js`,
      'https://js.paystream.example/v2/paystream.js',
      'https://tags.trackwell.example/t.js',
      'https://cdn.shimkit.example/v3/shim.min.js',
    ]);
    expect(res.events).toContainEqual({ type: 'discover', hosts: ['js.paystream.example', 'tags.trackwell.example', 'cdn.shimkit.example'], via: 'crawl' });
    expect(s.exec('subjs').exitCode).not.toBe(0);
  });

  it('a lapsed domain has no whois record, does not resolve, and still counts as looked up', () => {
    const s = session(lvl('nobody-home'));
    const who = s.exec('whois seatmapper.example');
    expect(who.all).toContain('No match for "SEATMAPPER.EXAMPLE"');
    expect(who.events).toEqual([{ type: 'whois', domain: 'seatmapper.example' }]);
    const dig = s.exec('dig static.seatmapper.example').all;
    expect(dig).toContain('status: NXDOMAIN');
    expect(dig).toContain('a.iana-servers.net.');
    const call = lvl('nobody-home').calls!.find((c) => c.host === 'static.seatmapper.example')!;
    expect(callAvailable(call, s.run())).toBe(true);
  });

  it('whois shows when a record last changed', () => {
    expect(session().exec('whois shimkit.example').all).toContain('Updated Date: 2027-01-19');
  });

  it('third-party script hosts are protected by the scope guard and never shadow assets', () => {
    const s = session();
    expect(s.exec('nuclei -u https://cdn.shimkit.example -silent').all).toContain('registered to Brightwave Network Ltd');
    expect(s.exec('nmap static.seatmapper.example').all).toContain('Failed to resolve');
    expect(isShadow(world, 'cdn.shimkit.example')).toBe(false);
    // Fetching the file a page loads is fine.
    expect(s.exec('curl -s https://cdn.shimkit.example/v3/shim.min.js').all).toContain("atob('");
  });

  it('on day 1 the homepage is fixed but the seat page is not', () => {
    const before = session(undefined, 0);
    expect(before.exec(`echo https://www.${R} | subjs | grep seatmapper`).out).toHaveLength(1);
    const after = session(lvl('did-they-fix-it'));
    expect(after.exec(`echo https://www.${R} | subjs | grep seatmapper`).out).toEqual([]);
    expect(after.exec(`echo https://tickets.${R} | subjs | grep seatmapper`).out).toEqual(['https://static.seatmapper.example/widget/seatmap.js']);
    expect(after.exec(`curl -s https://www.${R}`).all).not.toContain('seatmapper');
  });

  it('unapproved.txt must leave out the approved scripts', () => {
    const s = session(lvl('checkout'));
    s.exec(`echo https://pay.${R} | subjs > unapproved.txt`);
    expect(s.run().completed).not.toContain('diff');
  });

  it('rejects a lapsed domain with a whois record or a host that still resolves', () => {
    const bad = JSON.parse(JSON.stringify(world));
    bad.whois['seatmapper.example'] = { registrar: 'X', created: '2020-01-01', expires: '2030-01-01', registrant: 'Y', country: 'GB' };
    expect(() => validateWorld(bad, 'test')).toThrow(/has lapsed/);
    const bad2 = JSON.parse(JSON.stringify(world));
    bad2.hosts.find((h: { name: string }) => h.name === 'static.seatmapper.example').dns = { a: ['203.0.113.9'] };
    expect(() => validateWorld(bad2, 'test')).toThrow(/must be nxdomain/);
  });
});
