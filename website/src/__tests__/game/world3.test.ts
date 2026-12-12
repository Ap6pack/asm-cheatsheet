import { describe, it, expect } from 'vitest';
import { extractGameLevels, extractGameWorlds } from '../../lib/content/game';
import { createShellState, runCommand } from '../../lib/game/shell';
import { applyEvents, levelStatus, newRun, raceState } from '../../lib/game/level';
import type { ShellState } from '../../lib/game/shell';

const world = extractGameWorlds().find((w) => w.id === 'halcyon')!;
const levels = extractGameLevels().filter((l) => l.world === 'halcyon');
const D = 'halcyonlabs.example';
const REPO = `https://git.${D}/halcyon/agent-demo.git`;

function session(files: Record<string, string> = {}) {
  let state: ShellState = createShellState(world, null, files);
  return (cmd: string) => {
    const res = runCommand(world, state, cmd);
    state = res.state;
    return { ...res, out: res.lines.filter((l) => l.kind === 'out').map((l) => l.text) };
  };
}

describe('World 3: Halcyon Labs', () => {
  it('is the third world, with six levels numbered 13 to 18', () => {
    expect(world.order).toBe(3);
    expect(levels.map((l) => l.number)).toEqual([13, 14, 15, 16, 17, 18]);
  });

  it('alterx permutes known names, and dnsx keeps the ones that exist', () => {
    const sh = session({ 'subs.txt': `api.${D}\napp.${D}\n` });
    const perms = sh('alterx -l subs.txt -silent').out;
    expect(perms).toContain(`ml-api.${D}`);
    expect(perms).toContain(`app-dev.${D}`);
    expect(perms).not.toContain(`api.${D}`);
    expect(sh('alterx -l subs.txt -silent | dnsx -silent').out.sort()).toEqual([`app-dev.${D}`, `ml-api.${D}`]);
  });

  it('katana lists JavaScript endpoints only with -jc', () => {
    const sh = session();
    expect(sh(`katana -u https://app.${D} -silent`).out.join('\n')).not.toContain('backoffice');
    const js = sh(`katana -u https://app.${D} -jc -silent`);
    expect(js.out).toContain(`https://backoffice.${D}/internal/users`);
    expect(js.events).toContainEqual({ type: 'discover', hosts: expect.arrayContaining([`backoffice.${D}`, `inference.${D}`]), via: 'crawl' });
    expect(new Set(js.out).size).toBe(js.out.length);
  });

  it('trufflehog reports verified and unverified secrets, and filters with --results', () => {
    const sh = session();
    const all = sh(`trufflehog git ${REPO}`);
    expect(all.out.filter((l) => l.startsWith('Detector Type:'))).toEqual(['Detector Type: OpenAI', 'Detector Type: URI', 'Detector Type: AWS']);
    expect(all.events).toContainEqual({ type: 'discover', hosts: [`mlflow.${D}`], via: 'leak' });
    const verified = sh(`trufflehog git ${REPO} --results=verified`).out;
    expect(verified.join('\n')).not.toContain('AKIAIOSFODNN7EXAMPLE');
    expect(sh(`trufflehog git https://git.${D}/halcyon/nope.git`).exitCode).not.toBe(0);
  });

  it('every simulated secret is marked as an example', () => {
    for (const r of world.repos ?? []) for (const s of r.secrets) expect(s.raw).toContain('EXAMPLE');
  });

  it('cdncheck tells CDN and cloud addresses apart', () => {
    const sh = session();
    expect(sh(`subfinder -d ${D} -silent | cdncheck -mcdn -silent`).out).toEqual([`www.${D}`, `app.${D}`, `api.${D}`]);
    expect(sh(`cdncheck -i www-origin.${D} -resp -silent`).out).toEqual([`www-origin.${D} [cloud] [aws]`]);
    expect(sh(`cdncheck -i 198.51.100.11 -resp -silent`).out).toEqual(['198.51.100.11 [cdn] [cloudflare]']);
  });

  it('a service on a non-standard port answers only on that port', () => {
    const sh = session();
    expect(sh(`httpx -u ml-api.${D} -silent`).out).toEqual([]);
    expect(sh(`httpx -u ml-api.${D} -ports 11434 -silent`).out).toEqual([`http://ml-api.${D}:11434`]);
    expect(sh(`curl -s https://ml-api.${D}/`).exitCode).toBe(7);
    const tags = sh(`curl -s http://ml-api.${D}:11434/api/tags`);
    expect(tags.out.join('\n')).toContain('halcyon-support-ft');
    expect(tags.events).toContainEqual({ type: 'fetch', host: `ml-api.${D}`, path: '/api/tags' });
  });

  it('Model Rush is lost without probing port 11434', () => {
    const boss = levels.find((l) => l.slug === 'model-rush')!;
    let shell = createShellState(world, boss.tools, boss.files);
    let run = newRun(boss);
    for (const cmd of [`subfinder -d ${D} -silent | alterx -silent | dnsx -silent | httpx -sc -title -td`, 'ls', 'pwd']) {
      const res = runCommand(world, shell, cmd);
      shell = res.state;
      run = applyEvents(world, boss, run, res.events, shell).run;
    }
    expect(run.probed).not.toContain(`ml-api.${D}`);
    expect(raceState(boss, run)?.breached).toBe(`ml-api.${D}`);
    expect(levelStatus(boss, run).lost).toBe(true);
  });
});
