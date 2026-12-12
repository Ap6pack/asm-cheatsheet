import { describe, it, expect } from 'vitest';
import { extractGameLevels, extractGameWorlds } from '../../lib/content/game';
import { createShellState, runCommand } from '../../lib/game/shell';
import { applyEvents, levelStatus, newRun } from '../../lib/game/level';
import { inCidr, parseCidr, ptrLookup } from '../../lib/game/world';
import type { ShellState } from '../../lib/game/shell';

const world = extractGameWorlds().find((w) => w.id === 'kestrel')!;
const levels = extractGameLevels().filter((l) => l.world === 'kestrel');
const D = 'kestrelfreight.example';

function session(files: Record<string, string> = {}, writable: string[] = []) {
  let state: ShellState = createShellState(world, null, files, writable);
  return (cmd: string) => {
    const res = runCommand(world, state, cmd);
    state = res.state;
    return { ...res, state, out: res.lines.filter((l) => l.kind === 'out').map((l) => l.text) };
  };
}

describe('World 2: Kestrel Freight', () => {
  it('is the second world, with six levels numbered 7 to 12', () => {
    expect(world.order).toBe(2);
    expect(levels.map((l) => l.number)).toEqual([7, 8, 9, 10, 11, 12]);
  });

  it('CIDR helpers and reverse DNS stay inside the netblock', () => {
    expect(parseCidr('203.0.113.64/27')).not.toBeNull();
    expect(inCidr('203.0.113.77', '203.0.113.64/27')).toBe(true);
    expect(inCidr('203.0.113.96', '203.0.113.64/27')).toBe(false);
    expect(ptrLookup(world, '203.0.113.77')).toBe(`legacy-vpn.${D}`);
    expect(ptrLookup(world, '198.51.100.40')).toBeNull();
  });

  it('mapcidr expands a range into its addresses', () => {
    const sh = session();
    expect(sh('mapcidr -cidr 203.0.113.64/30 -silent').out).toEqual(['203.0.113.64', '203.0.113.65', '203.0.113.66', '203.0.113.67']);
    expect(sh('asnmap -org "Kestrel Freight" -silent | mapcidr -silent | wc -l').out).toEqual(['32']);
  });

  it('anew prints only the lines the file lacks, and appends them', () => {
    const sh = session({ 'known.txt': `www.${D}\n` }, ['known.txt']);
    const first = sh(`subfinder -d ${D} -silent | anew known.txt`);
    expect(first.out).toHaveLength(10);
    expect(first.out).not.toContain(`www.${D}`);
    expect(sh(`subfinder -d ${D} -silent | anew known.txt`).out).toEqual([]);
    expect(sh('wc -l known.txt').out[0]).toMatch(/^11/);
  });

  it('nuclei filters by severity and refuses vendor hosts', () => {
    const sh = session({ 'live.txt': `www.${D}\nwiki.${D}\ndev-portal.${D}\n` });
    const all = sh('nuclei -l live.txt -silent').out;
    expect(all.some((l) => l.includes('[info]'))).toBe(true);
    const crit = sh('nuclei -l live.txt -s critical,high -silent');
    expect(crit.out).toEqual([`[CVE-2023-22527] [http] [critical] https://wiki.${D}/template/aui/text-inline.vm`]);
    expect(crit.events).toContainEqual({ type: 'vuln', host: `wiki.${D}`, id: 'CVE-2023-22527', severity: 'critical' });
    const vendor = sh(`nuclei -u portal.${D}`);
    expect(vendor.out).toEqual([]);
    expect(vendor.events.some((e) => e.type === 'scope-block')).toBe(true);
  });

  it('wildcard DNS answers for names that do not exist', () => {
    const sh = session();
    const res = sh(`dig +short no-such-host-42.${D}`);
    expect(res.out).toEqual(['198.51.100.200']);
    expect(res.events).toContainEqual({ type: 'wildcard', name: `no-such-host-42.${D}` });
    // The apex itself is not a wildcard answer.
    expect(sh(`dig +short ${D}`).out).toEqual(['198.51.100.60']);
  });

  it('curl fetches flagged paths and 404s the rest', () => {
    const sh = session();
    const env = sh(`curl -s https://api.${D}/.env`);
    expect(env.out).toContain('APP_NAME=KestrelAPI');
    expect(env.events).toContainEqual({ type: 'fetch', host: `api.${D}`, path: '/.env' });
    expect(sh(`curl -s https://api.${D}/nope`).out.join('\n')).toContain('404');
  });

  it('a file goal fails if the saved file has excluded lines', () => {
    const level = levels.find((l) => l.slug === 'severity-matters')!;
    let shell = createShellState(world, level.tools, level.files, level.writable);
    let run = newRun(level);
    const res = runCommand(world, shell, 'nuclei -l live.txt -silent -o findings.txt');
    shell = res.state;
    run = applyEvents(world, level, run, res.events, shell).run;
    expect(run.completed).toContain('crit');
    expect(run.completed).not.toContain('save');
    expect(levelStatus(level, run).complete).toBe(false);
  });
});
