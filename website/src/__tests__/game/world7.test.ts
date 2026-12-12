import { describe, it, expect } from 'vitest';
import { extractGameLevels, extractGameWorlds, validateWorld } from '../../lib/content/game';
import { createShellState, runCommand } from '../../lib/game/shell';
import { applyEvents, newRun } from '../../lib/game/level';
import { resolve, zoneRecords } from '../../lib/game/world';
import type { ShellState } from '../../lib/game/shell';
import type { GameLevel } from '../../lib/game/types';

const world = extractGameWorlds().find((w) => w.id === 'wrenfield')!;
const levels = extractGameLevels().filter((l) => l.world === 'wrenfield');
const R = 'wrenfield.example';
const lvl = (slug: string) => levels.find((l) => l.slug === slug)!;

function session(level?: GameLevel) {
  let state: ShellState = createShellState(world, null, level?.files ?? {}, level?.writable ?? []);
  let run = level ? newRun(level) : null;
  const exec = (cmd: string) => {
    const res = runCommand(world, state, cmd);
    state = res.state;
    if (level && run) run = applyEvents(world, level, run, res.events, res.state).run;
    return { ...res, out: res.lines.filter((l) => l.kind === 'out').map((l) => l.text), all: res.lines.map((l) => l.text).join('\n') };
  };
  return { exec, run: () => run! };
}

describe('World 7: Wrenfield Borough Council', () => {
  it('is the seventh world, with levels 37 to 42', () => {
    expect(world.order).toBe(7);
    expect(levels.map((l) => l.number)).toEqual([37, 38, 39, 40, 41, 42]);
  });

  it('only the misconfigured nameserver hands over the zone', () => {
    const s = session();
    expect(s.exec(`dig axfr ${R} @ns1.${R}`).all).toContain('Transfer failed');
    const ok = s.exec(`dig axfr ${R} @ns2.${R}`);
    expect(ok.all).toContain(`intranet.${R}.`);
    expect(ok.events).toContainEqual(expect.objectContaining({ type: 'discover', via: 'axfr' }));
    const recon = s.exec(`dnsrecon -d ${R} -t axfr`).all;
    expect(recon).toContain('Zone Transfer Failed');
    expect(recon).toContain('Zone Transfer was successful!!');
    expect(zoneRecords(world, R).some(([n, , t]) => n === `elections.${R}` && t === 'NS')).toBe(true);
  });

  it('reads DMARC policies, and reports a missing one as NXDOMAIN', () => {
    const s = session();
    expect(s.exec(`dig +short TXT _dmarc.${R}`).out[0]).toContain('p=reject');
    expect(s.exec('dig +short TXT _dmarc.visitwrenfield.example').out[0]).toContain('p=none');
    expect(s.exec('dig TXT _dmarc.wrenfieldcouncil.example').all).toContain('status: NXDOMAIN');
    expect(s.exec(`dig NS ${R} +short`).out).toEqual([`ns1.${R}.`, `ns2.${R}.`]);
  });

  it('a dangling delegation fails with SERVFAIL, but the parent still refers to it', () => {
    const s = session();
    expect(resolve(world, `elections.${R}`).servfail).toBe(true);
    expect(s.exec(`dig elections.${R}`).all).toContain('status: SERVFAIL');
    expect(s.exec(`dig NS elections.${R} @ns1.${R} +short`).out).toContain('ns-1187.awsdns-20.org.');
    expect(s.exec(`dig +short library.${R}`).out).toEqual(['198.51.100.141']);
    expect(s.exec(`echo elections.${R} | dnsx -silent`).out).toEqual([]);
  });

  it('theHarvester finds addresses only through search engines, and hosts certificate logs never saw', () => {
    const s = session();
    const crt = s.exec(`theHarvester -d ${R} -b crtsh`).all;
    expect(crt).not.toContain(`@${R}`);
    expect(crt).not.toContain(`webmail.${R}`);
    const all = s.exec(`theHarvester -d ${R} -b all`).all;
    expect(all).toContain(`s.patel@${R}`);
    expect(all).toContain(`webmail.${R}:203.0.113.26`);
    expect(s.exec(`theHarvester -d ${R}`).exitCode).not.toBe(0);
  });

  it('testssl.sh flags deprecated protocols, and the scope guard keeps it off vendors', () => {
    const level = lvl('weak-locks');
    const s = session(level);
    const pay = s.exec(`testssl.sh --protocols pay.${R}`).all;
    expect(pay).toContain('TLS 1      offered (deprecated)');
    expect(pay).not.toContain('Overall Grade');
    expect(s.exec(`testssl.sh pay.${R}`).all).toContain('Grade capped to B. TLS 1.0 offered');
    expect(s.run().tls[`pay.${R}`]).toEqual(['deprecated']);
    s.exec(`testssl.sh sso.${R}`);
    expect(s.run().scopeBlocks).toEqual([`sso.${R}`]);
    expect(s.exec(`testssl.sh intranet.${R}`).all).toContain('TCP connect problem');
  });

  it('the spoofable list must not name the protected domain', () => {
    const level = lvl('return-to-sender');
    const s = session(level);
    s.exec('echo -e "wrenfield.example\\nvisitwrenfield.example\\nwrenfieldcouncil.example" > spoofable.txt');
    expect(s.run().completed).not.toContain('report');
    s.exec('echo -e "visitwrenfield.example\\nwrenfieldcouncil.example" > spoofable.txt');
    expect(s.run().completed).toContain('report');
  });

  it('rejects internal hosts with public addresses', () => {
    const bad = JSON.parse(JSON.stringify(world));
    bad.hosts.find((h: { name: string }) => h.name === `dc01.${R}`).dns.a = ['203.0.113.5'];
    expect(() => validateWorld(bad, 'test')).toThrow(/RFC 1918/);
  });
});
