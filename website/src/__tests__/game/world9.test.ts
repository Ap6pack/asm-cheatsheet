import { describe, it, expect } from 'vitest';
import { extractGameLevels, extractGameWorlds, validateWorld } from '../../lib/content/game';
import { createShellState, runCommand } from '../../lib/game/shell';
import { applyEvents, callAvailable, isShadow, makeCall, newRun } from '../../lib/game/level';
import type { ShellState } from '../../lib/game/shell';
import type { GameLevel } from '../../lib/game/types';

const world = extractGameWorlds().find((w) => w.id === 'fernhollow')!;
const levels = extractGameLevels().filter((l) => l.world === 'fernhollow');
const lvl = (slug: string) => levels.find((l) => l.slug === slug)!;
const HASH = '-1137294718';

function session(level?: GameLevel) {
  let state: ShellState = createShellState(world, null, level?.files ?? {}, level?.writable ?? []);
  let run = level ? newRun(level) : null;
  const exec = (cmd: string) => {
    const res = runCommand(world, state, cmd);
    state = res.state;
    if (level && run) run = applyEvents(world, level, run, res.events, res.state).run;
    return { ...res, out: res.lines.filter((l) => l.kind === 'out').map((l) => l.text), all: res.lines.map((l) => l.text).join('\n') };
  };
  return { exec, run: () => run!, state: () => state };
}

describe('World 9: Fernhollow Holidays', () => {
  it('is the ninth world, with levels 49 to 54', () => {
    expect(world.order).toBe(9);
    expect(levels.map((l) => l.number)).toEqual([49, 50, 51, 52, 53, 54]);
  });

  it('httpx -favicon prints the hash, and shodan finds every server sharing it', () => {
    const s = session();
    expect(s.exec('httpx -u www.fernhollow.example -favicon').out).toEqual([`https://www.fernhollow.example [${HASH}]`]);
    const hits = s.exec(`shodan search http.favicon.hash:${HASH} --fields hostnames,org`).out;
    expect(hits).toContain('www.fernhollow-escapes.example\tAmazon Web Services');
    expect(hits).toContain('login.fernholow.example\tLowtide Hosting');
    expect(hits).toContain('fernhollow.sunreach-travel.example\tHarbourline Hosting');
    // The cruise brand has its own icon: only the analytics tag finds it.
    expect(hits.join('\n')).not.toContain('fernhollow-cruises');
    expect(s.exec('shodan search http.html:G-FHX7Q2K9EX --fields hostnames').out).toContain('www.fernhollow-cruises.example');
  });

  it('shodan ssl: matches the organisation in certificates, not copies of the icon', () => {
    const s = session();
    const hits = s.exec('shodan search ssl:"Fernhollow Holidays Ltd" --fields hostnames').out;
    expect(hits).toEqual(expect.arrayContaining(['mq.fhtravel.example', 'api.fhtravel.example']));
    expect(hits).not.toContain('login.fernholow.example');
  });

  it('whois shows registrations, and refuses hostnames', () => {
    const s = session();
    const fake = s.exec('whois fernholow.example');
    expect(fake.all).toContain('Registrant Organization: REDACTED FOR PRIVACY');
    expect(fake.all).toContain('Creation Date: 2027-03-05');
    expect(fake.events).toEqual([{ type: 'whois', domain: 'fernholow.example' }]);
    expect(s.exec('whois fhtravel.example').all).toContain('Registrant Organization: Fernhollow Holidays Ltd');
    const host = s.exec('whois www.fernhollow-escapes.example');
    expect(host.exitCode).not.toBe(0);
    expect(host.all).toContain('Try whois fernhollow-escapes.example');
  });

  it('the scope guard stops active scans of domains registered to someone else', () => {
    const s = session();
    const blocked = s.exec('nuclei -u https://login.fernholow.example -silent');
    expect(blocked.all).toContain('registered to someone else');
    expect(blocked.events).toContainEqual({ type: 'scope-block', host: 'login.fernholow.example' });
    expect(s.exec('nmap fernhollow.sunreach-travel.example').all).toContain('Sunreach Travel Group plc');
    // Passive lookups and a plain web request are fine.
    expect(s.exec('httpx -u login.fernholow.example -title').out).toEqual(['https://login.fernholow.example [Fernhollow Holidays | Sign in to your booking]']);
    expect(s.state().scopeBlocks).toHaveLength(2);
  });

  it('someone else\'s hosts are never shadow assets', () => {
    expect(isShadow(world, 'www.fernhollow-escapes.example')).toBe(true);
    expect(isShadow(world, 'login.fernholow.example')).toBe(false);
  });

  it('calls after whois open once the domain is looked up', () => {
    const level = lvl('whose-is-it');
    const s = session(level);
    const call = level.calls!.find((c) => c.host === 'login.fernholow.example')!;
    expect(callAvailable(call, s.run())).toBe(false);
    s.exec('whois fernholow.example');
    expect(callAvailable(call, s.run())).toBe(true);
    expect(makeCall(level, s.run(), call.host, 'finding')?.correct).toBe(true);
  });

  it('nuclei reports the ActiveMQ bug on its OpenWire port', () => {
    const s = session();
    expect(s.exec('nuclei -u mq.fhtravel.example -tags kev -silent').out).toEqual(['[CVE-2023-46604] [network] [critical] mq.fhtravel.example:61616']);
  });

  it('new-roots.txt must leave out the lookalike and the partner', () => {
    const level = lvl('tag-youre-it');
    const s = session(level);
    s.exec('echo fernholow.example >> new-roots.txt');
    s.exec('echo fernhollow-cruises.example >> new-roots.txt');
    expect(s.run().completed).not.toContain('roots');
  });

  it('rejects whois records for domains outside the world', () => {
    const bad = JSON.parse(JSON.stringify(world));
    bad.whois['elsewhere.example'] = { registrar: 'X', created: '2020-01-01', expires: '2030-01-01', registrant: 'Y', country: 'GB' };
    expect(() => validateWorld(bad, 'test')).toThrow(/whois records are for the world's root domains/);
  });
});
