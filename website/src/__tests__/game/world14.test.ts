import { describe, it, expect } from 'vitest';
import { extractGameLevels, extractGameWorlds, validateWorld } from '../../lib/content/game';
import { createShellState, runCommand } from '../../lib/game/shell';
import { applyEvents, newRun } from '../../lib/game/level';
import { decodeJwt } from '../../lib/game/tools/jwt';
import type { ShellState } from '../../lib/game/shell';
import type { GameLevel } from '../../lib/game/types';

const world = extractGameWorlds().find((w) => w.id === 'ravensgate')!;
const levels = extractGameLevels().filter((l) => l.world === 'ravensgate');
const lvl = (slug: string) => levels.find((l) => l.slug === slug)!;
const R = 'ravensgate.example';

function session(level?: GameLevel) {
  let state: ShellState = createShellState(world, null, level?.files ?? {}, level?.writable ?? [], level?.startDay ?? 0);
  let run = level ? newRun(level) : null;
  const exec = (cmd: string) => {
    const res = runCommand(world, state, cmd);
    state = res.state;
    if (level && run) run = applyEvents(world, level, run, res.events, res.state).run;
    return { ...res, out: res.lines.filter((l) => l.kind === 'out').map((l) => l.text), all: res.lines.map((l) => l.text).join('\n') };
  };
  return { exec, run: () => run! };
}

const TOKEN = (url: string) => `curl -s ${url} | grep -o 'eyJ[^"]*' | jwt decode -`;

describe('World 14: Ravensgate Insurance', () => {
  it('is the fourteenth world, with levels 79 to 84', () => {
    expect(world.order).toBe(14);
    expect(levels.map((l) => l.number)).toEqual([79, 80, 81, 82, 83, 84]);
  });

  it('the legacy identity provider still accepts the password and implicit grants', () => {
    const s = session(lvl('who-logs-you-in'));
    const q = (h: string) => s.exec(`curl -s https://${h}/.well-known/openid-configuration | jq -r '.grant_types_supported[]'`).out;
    expect(q(`sso.${R}`)).toEqual(['authorization_code', 'refresh_token']);
    expect(q(`auth-legacy.${R}`)).toEqual(['authorization_code', 'implicit', 'password', 'refresh_token']);
  });

  it('jwt decode prints the header and claims, and records which host handed the token out', () => {
    const s = session(lvl('token-in-the-page'));
    const res = s.exec(TOKEN(`https://agents.${R}/app.js`));
    expect(res.out.slice(0, 3)).toEqual(['', 'Token header', '------------']);
    expect(res.out).toContain('Token claims');
    expect(res.out).toContain('  "sub": "svc-underwriter-admin",');
    expect(res.out).toContain('  "exp": 2145916800');
    expect(res.events).toContainEqual({ type: 'jwt', host: `agents.${R}`, sub: 'svc-underwriter-admin' });
    expect(s.run().jwts[`agents.${R}`]).toEqual(['svc-underwriter-admin']);
    expect(s.run().completed).toContain('agents');
  });

  it('jwt decode -j prints JSON, and the guest token lasts 15 minutes', () => {
    const s = session();
    const out = s.exec(TOKEN(`https://quotes.${R}/`).replace('jwt decode -', 'jwt decode -j -')).out.join('\n');
    const { header, payload } = JSON.parse(out);
    expect(header.alg).toBe('RS256');
    expect(payload.scope).toBe('quotes:read');
    expect(payload.exp - payload.iat).toBe(900);
  });

  it('jwt refuses what it does not simulate, and rejects a broken token', () => {
    const s = session();
    expect(s.exec('jwt encode sub=admin').all).toContain('only jwt decode is simulated');
    expect(s.exec('jwt decode not.a-token').all).toContain('is invalid');
    expect(s.exec('jwt decode onlyonepart').all).toContain("doesn't have three parts");
    expect(s.exec('jwt decode -').all).toContain('reads the token from a pipe');
    expect(decodeJwt('eyJhbGciOiJub25lIn0.eyJzdWIiOiJ4In0.')).toEqual({ header: { alg: 'none' }, claims: { sub: 'x' } });
  });

  it("claims admin shows a sign-up form; HR's /register redirects to the SSO", () => {
    const s = session(lvl('sign-me-up'));
    expect(s.exec(`curl -s https://claims-admin.${R}/register`).all).toContain('Create your account');
    const hr = s.exec(`curl -si https://hr.${R}/register`).out;
    expect(hr[0]).toBe('HTTP/1.1 302 Found');
    expect(hr.some((l) => l.startsWith(`location: https://sso.${R}/oauth2/authorize`))).toBe(true);
  });

  it("the agents login page trusts a callback on a dangling GitHub Pages name", () => {
    const s = session(lvl('dangling-redirect'));
    s.exec(`curl -s https://agents.${R}/login | grep -o 'redirect_uri=[^"]*' | cut -d/ -f3 > callbacks.txt`);
    expect(s.exec('cat callbacks.txt').out).toEqual([`agents.${R}`, `agents-old.${R}`]);
    const res = s.exec('subzy run --targets callbacks.txt --hide_fails');
    expect(res.out).toHaveLength(1);
    expect(res.events).toContainEqual({ type: 'vuln', host: `agents-old.${R}`, id: 'takeover:github-pages', severity: 'high' });
  });

  it("the partner issuer's JWKS holds the private key; the SSO's holds only the public one", () => {
    const s = session(lvl('private-parts'));
    const iss = s.exec(`curl -s https://partners.${R}/api/session | jq -r .token | jwt decode -j - | jq -r .payload.iss`).out;
    expect(iss).toEqual([`https://id.partners.${R}`]);
    const keys = (h: string) => s.exec(`curl -s https://${h}/.well-known/jwks.json | jq -r '.keys[] | keys[]'`).out;
    expect(keys(`id.partners.${R}`)).toEqual(expect.arrayContaining(['d', 'p', 'q']));
    expect(keys(`sso.${R}`)).toEqual(['alg', 'e', 'kid', 'kty', 'n', 'use']);
  });

  it('rejects a token whose signature could pass for a real one, or that its host does not serve', () => {
    const bad = JSON.parse(JSON.stringify(world));
    const t = bad.tokens[0].token as string;
    bad.tokens[0].token = t.slice(0, t.lastIndexOf('.') + 1) + 'c2lnbmF0dXJl';
    expect(() => validateWorld(bad, 'test')).toThrow(/doesn't appear|EXAMPLE/);
    const bad2 = JSON.parse(JSON.stringify(world));
    bad2.tokens[0].host = `quotes.${R}`;
    expect(() => validateWorld(bad2, 'test')).toThrow(/doesn't appear/);
  });
});
