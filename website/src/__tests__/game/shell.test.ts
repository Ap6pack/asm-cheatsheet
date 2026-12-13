import { describe, it, expect } from 'vitest';
import { extractGameLevels, extractGameWorlds } from '../../lib/content/game';
import { createShellState, runCommand } from '../../lib/game/shell';
import { applyEvents, levelStatus, makeCall, newRun, rankFor } from '../../lib/game/level';
import type { ShellState } from '../../lib/game/shell';

const world = extractGameWorlds()[0];
const levels = extractGameLevels().filter((l) => l.world === world.id);

function session(allowed: string[] | null = null) {
  let state: ShellState = createShellState(world, allowed);
  return (cmd: string) => {
    const res = runCommand(world, state, cmd);
    state = res.state;
    return { ...res, text: res.lines.map((l) => l.text), out: res.lines.filter((l) => l.kind === 'out').map((l) => l.text) };
  };
}

describe('Shadow Hunt shell', () => {
  it('pipes, redirects and reads files back', () => {
    const sh = session();
    expect(sh('subfinder -d bramblebean.example -silent > subs.txt').out).toEqual([]);
    expect(sh('wc -l subs.txt').out).toEqual(['11 subs.txt']);
    expect(sh('cat subs.txt | grep staging').out).toEqual(['staging-api.bramblebean.example']);
    expect(sh('ls').out[0]).toContain('subs.txt');
  });

  it('does not mutate the state it was given', () => {
    const state = createShellState(world);
    runCommand(world, state, 'echo hi > note.txt');
    expect(state.files['note.txt']).toBeUndefined();
    expect(state.commandCount).toBe(0);
  });

  it('keeps case files read-only', () => {
    const sh = session();
    expect(sh('echo x > scope.txt').text.join()).toMatch(/Permission denied/);
    expect(sh('rm asset-register.csv').text.join()).toMatch(/Permission denied/);
  });

  it('suggests a command for typos and rejects unsupported syntax clearly', () => {
    const sh = session();
    expect(sh('subfindr -d x').text).toContain('Did you mean: subfinder?');
    expect(sh('ls && ls').text.join()).toMatch(/bash:/);
  });

  it('locks tools the level has not unlocked', () => {
    const sh = session(['subfinder']);
    const res = sh('httpx -l subs.txt');
    expect(res.exitCode).toBe(126);
    expect(res.text.join()).toMatch(/locked/);
  });

  it('stops nmap at the scope guard for vendor-run hosts', () => {
    const sh = session();
    const res = sh('nmap -sV support.bramblebean.example');
    expect(res.lines.some((l) => l.kind === 'guard' && /Zendesk/.test(l.text))).toBe(true);
    expect(res.events).toContainEqual({ type: 'scope-block', host: 'support.bramblebean.example' });
    expect(res.state.scopeBlocks).toEqual(['support.bramblebean.example']);
  });

  it('emits a pipeline event when two ASM tools are chained', () => {
    const sh = session();
    const res = sh('subfinder -d bramblebean.example -silent | httpx -sc');
    expect(res.events).toContainEqual({ type: 'pipeline', tools: ['subfinder', 'httpx'] });
  });

  it('answers sudo with the classic refusal and an easter egg', () => {
    const res = session()('sudo nmap -sS www.bramblebean.example');
    expect(res.text.join('\n')).toMatch(/not in the sudoers file/);
    expect(res.events).toContainEqual({ type: 'easter-egg', id: 'sudo' });
  });

  it('dnsx drops names that no longer resolve', () => {
    const out = session()('subfinder -d bramblebean.example -silent | dnsx -silent').out;
    expect(out).toHaveLength(10);
    expect(out).not.toContain('dev.bramblebean.example');
  });
});

describe('Shadow Hunt level rules', () => {
  const knock = levels.find((l) => l.slug === 'knock-knock')!;

  function play(level = knock, commands: string[]) {
    let shell = createShellState(world, level.tools, level.files);
    let run = newRun(level);
    for (const c of commands) {
      const res = runCommand(world, shell, c);
      shell = res.state;
      run = applyEvents(world, level, run, res.events, shell).run;
    }
    return { shell, run };
  }

  it('a scope violation costs the second star', () => {
    let { run } = play(knock, ['nmap shop.bramblebean.example', ...knock.solution]);
    for (const c of knock.calls!) run = makeCall(knock, run, c.host, c.verdict)!.run;
    const status = levelStatus(knock, run);
    expect(status.complete).toBe(true);
    expect(status.starChecks[1].met).toBe(false);
  });

  it('a wrong call is final and caps a completed run at one star', () => {
    let { run } = play(knock, knock.solution);
    const [first, ...rest] = knock.calls!;
    run = makeCall(knock, run, first.host, first.verdict === 'finding' ? 'fine' : 'finding')!.run;
    expect(makeCall(knock, run, first.host, first.verdict)).toBeNull();
    for (const c of rest) run = makeCall(knock, run, c.host, c.verdict)!.run;
    expect(levelStatus(knock, run).wrongCalls).toBe(1);
    expect(levelStatus(knock, run).stars).toBe(1);
  });

  it('calls wait for their evidence', () => {
    const { run } = play(knock, ['cat scope.txt']);
    expect(makeCall(knock, run, `staging-api.${world.rootDomain}`, 'finding')).toBeNull();
  });

  it('pays XP for each new asset once', () => {
    const lights = levels[0];
    const { run } = play(lights, ['subfinder -d bramblebean.example -silent', 'subfinder -d bramblebean.example -silent']);
    expect(run.revealed).toHaveLength(11);
    expect(run.xp).toBe(11 * 5 + 7 * 10 + 50);
  });

  it('ranks climb with XP', () => {
    expect(rankFor(0).title).toBe('Intern');
    expect(rankFor(21_400).title).toBe('Attack Surface Legend');
    expect(rankFor(1600).title).toBe('Shadow Hunter');
    expect(rankFor(21_400).next).toBeNull();
  });
});
