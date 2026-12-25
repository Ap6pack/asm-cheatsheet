import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';
import { extractGameLevels, extractGameWorlds } from '../../lib/content/game';
import { createShellState } from '../../lib/game/shell';
import { applyEvents, levelStatus, newRun } from '../../lib/game/level';
import { nextMove } from '../../lib/game/guide';
import { plainOutput } from '../../lib/game/linux/output';
import { applyReport, pipedTools } from '../../lib/game/linux/report';
import { machineSpec, supportsLinux } from '../../lib/game/linux/spec';

const worlds = extractGameWorlds();
const levels = extractGameLevels(worlds);
const world = worlds.find((w) => w.id === 'bramblebean')!;
const worldOne = levels.filter((l) => l.world === world.id);
const spec = machineSpec(world, worldOne[0]);
const host = (name: string) => spec.hosts.find((h) => h.name === `${name}.bramblebean.example`)!;

describe('the level a Linux machine gets', () => {
  it('is offered for World 1 only', () => {
    const offered = levels.filter((l) => supportsLinux(worlds.find((w) => w.id === l.world)!, l));
    expect(offered).toEqual(worldOne);
  });

  it('carries DNS, vendors and names that no longer resolve', () => {
    expect(host('shop')).toMatchObject({ cname: 'shops.myshopify.com', vendor: 'Shopify', nx: false });
    expect(host('dev')).toMatchObject({ nx: true, addrs: [], ports: [] });
    expect(spec.passive['bramblebean.example']).toHaveLength(11);
  });

  it('gives every host with a website a port that answers', () => {
    for (const h of spec.hosts.filter((x) => x.http && !x.nx)) expect(h.ports.length, h.name).toBeGreaterThan(0);
  });

  it('has the level files and marks the case files read-only', () => {
    expect(Object.keys(spec.files)).toEqual(expect.arrayContaining(['scope.txt', 'asset-register.csv']));
    expect(spec.readOnly).toContain('scope.txt');
  });

  it('matches what the agent in vm/agent reads', () => {
    const go = readFileSync('../vm/agent/spec.go', 'utf8');
    for (const key of Object.keys(spec)) expect(go).toMatch(new RegExp(`json:"${key}[",]`));
  });
});

describe('reports from the Linux machine', () => {
  it('finds recon tools joined by pipes', () => {
    expect(pipedTools('subfinder -d x -silent | httpx -sc')).toEqual(['subfinder', 'httpx']);
    expect(pipedTools('time subfinder -d x | tee a | dnsx | httpx > out')).toEqual(['subfinder', 'dnsx', 'httpx']);
    expect(pipedTools('subfinder -d x; httpx -l a')).toHaveLength(1);
    expect(pipedTools('subfinder -d x || httpx -l a')).toHaveLength(1);
    expect(pipedTools('grep "subfinder | httpx" notes.txt')).toEqual([]);
  });

  it('scores a level the same way as the built-in terminal', () => {
    const level = worldOne[0];
    let shell = createShellState(world, level.tools, level.files, level.writable, level.startDay);
    let run = newRun(level);
    const report = (command: string, events: Parameters<typeof applyReport>[1]['events'], files: Record<string, string>) => {
      const res = applyReport(shell, { type: 'command', command, exit: 0, events, files });
      shell = res.state;
      run = applyEvents(world, level, run, res.events, shell).run;
    };
    report('less asset-register.csv', [{ type: 'read', file: 'asset-register.csv' }], shell.files);
    expect(nextMove(world, level, shell, run)).toMatchObject({ kind: 'command', command: expect.stringContaining('subfinder') });
    const names = spec.passive['bramblebean.example'];
    report('subfinder -d bramblebean.example > subs.txt', [{ type: 'discover', hosts: names, via: 'passive' }], {
      ...shell.files,
      'subs.txt': `${names.join('\n')}\n`,
    });
    expect(levelStatus(level, run)).toMatchObject({ complete: true, stars: 3 });
  });

  it('counts a blocked scan as a scope violation', () => {
    const level = worldOne[3];
    const shell = createShellState(world, level.tools, level.files, level.writable, level.startDay);
    const res = applyReport(shell, {
      type: 'command',
      command: 'nmap shop.bramblebean.example',
      exit: 0,
      events: [{ type: 'scope-block', host: 'shop.bramblebean.example' }],
    });
    expect(res.state.scopeBlocks).toEqual(['shop.bramblebean.example']);
    expect(levelStatus(level, applyEvents(world, level, newRun(level), res.events, res.state).run).availableStars).toBeLessThan(3);
  });
});

it('strips prompts and terminal codes from output', () => {
  const raw =
    '\x1b[32manalyst@asm-lab\x1b[0m:\x1b[34m~\x1b[0m$ dig +short x\r\n\x1b[?2004l198.51.100.10\r\n198.51.100.11\r\n\x1b[32manalyst@asm-lab\x1b[0m:~$ ';
  expect(plainOutput(raw)).toEqual(['198.51.100.10', '198.51.100.11']);
  expect(plainOutput('')).toEqual([]);
});
