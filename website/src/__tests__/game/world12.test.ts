import { describe, it, expect } from 'vitest';
import { extractGameLevels, extractGameWorlds, validateWorld } from '../../lib/content/game';
import { createShellState, runCommand } from '../../lib/game/shell';
import { applyEvents, newRun } from '../../lib/game/level';
import type { ShellState } from '../../lib/game/shell';
import type { GameLevel } from '../../lib/game/types';

const world = extractGameWorlds().find((w) => w.id === 'quillmoor')!;
const levels = extractGameLevels().filter((l) => l.world === 'quillmoor');
const lvl = (slug: string) => levels.find((l) => l.slug === slug)!;
const R = 'quillmoor.example';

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

describe('World 12: Quillmoor Software', () => {
  it('is the twelfth world, with levels 67 to 72', () => {
    expect(world.order).toBe(12);
    expect(levels.map((l) => l.number)).toEqual([67, 68, 69, 70, 71, 72]);
  });

  it('zizmor audits a repository on the GitHub server in GH_HOST and reports each finding', () => {
    const s = session(lvl('pwn-request'));
    const res = s.exec('zizmor quillmoor/sdk-python');
    expect(res.all).toContain('error[dangerous-triggers]: use of fundamentally insecure workflow trigger');
    expect(res.all).toContain('--> quillmoor/sdk-python/.github/workflows/pr-preview.yml:3:1');
    expect(res.all).toContain('1 finding: 0 unknown, 0 informational, 0 low, 0 medium, 1 high');
    expect(res.exitCode).toBe(14);
    expect(res.events).toEqual([{ type: 'audit', repo: 'quillmoor/sdk-python', audits: ['dangerous-triggers'] }]);
    const clean = s.exec('zizmor quillmoor/website');
    expect(clean.out).toEqual(['No findings to report. Good job!']);
    expect(clean.exitCode).toBe(0);
    expect(s.run().completed).toContain('site');
  });

  it('zizmor filters by severity, and needs a token and a repository that exists', () => {
    const s = session();
    expect(s.exec('zizmor --min-severity high quillmoor/release-tools').all).not.toContain('excessive-permissions');
    expect(s.exec('zizmor quillmoor/nope').all).toContain('404 Not Found');
    expect(s.exec('zizmor').exitCode).toBe(2);
    expect(s.exec('zizmor --gh-hostname github.com quillmoor/docs').all).toContain('api.github.com');
    s.exec('export GH_TOKEN=');
    expect(s.exec('zizmor quillmoor/docs').all).toContain('remote inputs require a GitHub token');
  });

  it('a compromised action leaves secrets in the public log, double base64-encoded', () => {
    const s = session(lvl('changed-files'));
    const res = s.exec(`curl -s https://builds.${R}/release-tools/run-388.log | tail -1 | base64 -d | base64 -d`);
    expect(res.out).toEqual([
      '"GITHUB_TOKEN":{"value":"EXAMPLE-expired-run-token","isSecret":true}',
      '"NPM_PUBLISH_TOKEN":{"value":"quillmoor-npm-EXAMPLE-7f3a9","isSecret":true}',
    ]);
    expect(s.exec('echo hi | base64').out).toEqual(['aGkK']);
    expect(s.exec('echo aGkK | base64 -d').out).toEqual(['hi']);
    expect(s.exec('echo "not base64!" | base64 -d').exitCode).not.toBe(0);
  });

  it('npm view shows published packages and 404s the rest, and never installs anything', () => {
    const s = session(lvl('name-squat'));
    const ui = s.exec('npm view @quillmoor/ui');
    expect(ui.all).toContain('- quillmoor-bot <npm@quillmoor.example>');
    expect(ui.events).toEqual([{ type: 'package', name: '@quillmoor/ui', published: true }]);
    expect(s.exec('npm view @quillmoor/ui version').out).toEqual(['3.4.1']);
    const missing = s.exec('npm view quillmoor-build-tools@^2.1.0');
    expect(missing.all).toContain("'quillmoor-build-tools@*' is not in this registry.");
    expect(missing.events).toEqual([{ type: 'package', name: 'quillmoor-build-tools', published: false }]);
    expect(s.exec('npm install quillmoor-build-tools').all).toContain('only "npm view <package>" is simulated');
  });

  it('unclaimed.txt must leave out the scoped package, even though it 404s too', () => {
    const bad = session(lvl('name-squat'));
    bad.exec('echo @quillmoor/internal-auth > unclaimed.txt');
    expect(bad.run().completed).not.toContain('file');
    const good = session(lvl('name-squat'));
    good.exec('echo quillmoor-build-tools > unclaimed.txt');
    expect(good.run().completed).toContain('file');
  });

  it('the website serves .git/config with a token in it; the docs site does not', () => {
    const s = session();
    expect(s.exec(`curl -s https://www.${R}/.git/config`).all).toContain('deploy-bot:EXAMPLE-deploy-token-4b1e9c@git.');
    expect(s.exec(`curl -s https://docs.${R}/.git/config`).all).toContain('404 Not Found');
  });

  it('rejects an unknown zizmor audit, and a credential env var without EXAMPLE', () => {
    const bad = JSON.parse(JSON.stringify(world));
    bad.repos[0].workflows[0].findings[0].audit = 'made-up-audit';
    expect(() => validateWorld(bad, 'test')).toThrow(/audit must be one of/);
    const bad2 = JSON.parse(JSON.stringify(world));
    bad2.env.GH_TOKEN = 'abc123';
    expect(() => validateWorld(bad2, 'test')).toThrow(/EXAMPLE/);
  });
});
