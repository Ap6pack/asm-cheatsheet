import { describe, it, expect } from 'vitest';
import { extractGameLevels, extractGameWorlds, validateWorld } from '../../lib/content/game';
import { createShellState, runCommand } from '../../lib/game/shell';
import { applyEvents, callAvailable, newRun } from '../../lib/game/level';
import type { ShellState } from '../../lib/game/shell';
import type { GameLevel } from '../../lib/game/types';

const world = extractGameWorlds().find((w) => w.id === 'marrowfield')!;
const levels = extractGameLevels().filter((l) => l.world === 'marrowfield');
const R = 'marrowfield.example';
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

describe('World 8: Marrowfield Outfitters', () => {
  it('is the eighth world, with levels 43 to 48', () => {
    expect(world.order).toBe(8);
    expect(levels.map((l) => l.number)).toEqual([43, 44, 45, 46, 47, 48]);
  });

  it('shodan search filters by net, org and port, and finds unregistered hosts', () => {
    const s = session();
    const net = s.exec('shodan search net:198.51.100.0/25');
    expect(net.out).toHaveLength(14);
    expect(net.events).toContainEqual(expect.objectContaining({ type: 'discover', via: 'search' }));
    expect(s.exec('shodan search org:"Marrowfield Outfitters" port:3389').out).toEqual([`198.51.100.20\t3389\tlegacy.${R}\tMicrosoft Terminal Services`]);
    expect(s.exec('shodan count port:22').out).toEqual(['1']);
    expect(s.exec('shodan search --fields ip_str,port port:9200').out).toEqual(['198.51.100.30\t9200']);
    expect(s.exec('shodan search vuln:CVE-2024-3400').exitCode).not.toBe(0);
  });

  it('shodan host shows a stale snapshot, and only takes an address', () => {
    const s = session();
    const staging = s.exec('shodan host 198.51.100.30').all;
    expect(staging).toContain('Updated:                 2027-01-12');
    expect(staging).toContain('9200/tcp Elastic Elasticsearch 7.10.2');
    expect(s.exec(`nmap -p 9200 staging.${R}`).all).toMatch(/9200\/tcp\s+filtered/);
    expect(s.exec(`shodan host staging.${R}`).all).toContain('dig +short');
    expect(s.exec('shodan host 198.51.100.31').all).toContain('CVE-2023-38408');
    expect(s.exec('shodan host 203.0.113.9').exitCode).not.toBe(0);
  });

  it('an index lookup is evidence for a call', () => {
    const level = lvl('ask-the-index');
    const s = session(level);
    s.exec('shodan host 198.51.100.20');
    expect(s.run().indexed).toEqual([`legacy.${R}`]);
    expect(callAvailable(level.calls![0], s.run())).toBe(true);
  });

  it('cross-referencing the KEV list keeps only exploited findings', () => {
    const s = session(lvl('kev-first'));
    s.exec('cut -d, -f1 kev.csv > kev-ids.txt');
    s.exec('nuclei -l hosts.txt -silent | grep -F -f kev-ids.txt > urgent.txt');
    const urgent = s.exec('cat urgent.txt').out;
    expect(urgent).toHaveLength(3);
    expect(urgent.join('\n')).not.toContain('grafana');
    expect(s.run().completed).toEqual(expect.arrayContaining(['ids', 'urgent']));
  });

  it('a ranking must be in order', () => {
    const level = lvl('rank-it');
    const s = session(level);
    s.exec(`echo -e "gateway.${R}\\nvpn.${R}\\ntransfer.${R}" > top3.txt`);
    expect(s.run().completed).not.toContain('rank');
    s.exec(`echo -e "vpn.${R}\\ntransfer.${R}\\ngateway.${R}" > top3.txt`);
    expect(s.run().completed).toContain('rank');
  });

  it('rejects index records on vendor or internal hosts', () => {
    const bad = JSON.parse(JSON.stringify(world));
    bad.hosts.find((h: { name: string }) => h.name === `www.${R}`).vendor = 'Cloudflare';
    bad.hosts.find((h: { name: string }) => h.name === `www.${R}`).indexed = { lastSeen: '2027-01-01' };
    expect(() => validateWorld(bad, 'test')).toThrow(/shodan only indexes/);
  });
});
