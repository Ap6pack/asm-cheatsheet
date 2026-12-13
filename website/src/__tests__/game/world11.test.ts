import { describe, it, expect } from 'vitest';
import { extractGameLevels, extractGameWorlds, validateWorld } from '../../lib/content/game';
import { createShellState, runCommand } from '../../lib/game/shell';
import { applyEvents, isShadow, newRun } from '../../lib/game/level';
import type { ShellState } from '../../lib/game/shell';
import type { GameLevel } from '../../lib/game/types';

const world = extractGameWorlds().find((w) => w.id === 'hollowmere')!;
const levels = extractGameLevels().filter((l) => l.world === 'hollowmere');
const lvl = (slug: string) => levels.find((l) => l.slug === slug)!;
const R = 'hollowmere.example';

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

describe('World 11: Hollowmere Eats', () => {
  it('is the eleventh world, with levels 61 to 66', () => {
    expect(world.order).toBe(11);
    expect(levels.map((l) => l.number)).toEqual([61, 62, 63, 64, 65, 66]);
  });

  it('apkleaks lists the IPs, secrets and links inside an app, and maps our hosts', () => {
    const s = session(lvl('in-your-pocket'));
    const res = s.exec('apkleaks -f hollowmere-eats-4.2.apk');
    expect(res.all).toContain("** Scanning against 'com.hollowmere.eats'");
    expect(res.out).toContain('- 10.20.0.15');
    expect(res.out).toContain('- PAYSTREAM_SECRET_KEY = "paystream_sec_EXAMPLE_9c1d7b"');
    expect(res.out).toContain(`- https://api-staging.${R}/`);
    expect(res.events).toContainEqual({ type: 'discover', hosts: [`api.${R}`, `api-staging.${R}`, `cdn.${R}`, `www.${R}`], via: 'app' });
    expect(s.run().apps).toContain(`api-staging.${R}`);
    expect(isShadow(world, `api-staging.${R}`)).toBe(true);
  });

  it('apkleaks needs an APK that exists', () => {
    const s = session(lvl('in-your-pocket'));
    expect(s.exec('apkleaks').all).toContain('the following arguments are required: -f/--file');
    expect(s.exec('apkleaks -f nope.apk').all).toContain("It's not a file: nope.apk");
    expect(s.exec('apkleaks -f nope.apk').exitCode).not.toBe(0);
  });

  it('jq keys[] lists the paths in an API spec, and staging has admin ones', () => {
    const s = session();
    const pub = s.exec(`curl -s https://api.${R}/openapi.json | jq -r '.paths | keys[]'`).out;
    const stg = s.exec(`curl -s https://api-staging.${R}/openapi.json | jq -r '.paths | keys[]'`).out;
    expect(pub.some((p) => p.includes('/internal/'))).toBe(false);
    expect(stg).toContain('/internal/admin/users');
    expect(stg).toContain('/internal/debug/config');
  });

  it('assetlinks.json names a second app the register does not know about', () => {
    const s = session();
    expect(s.exec(`curl -s https://www.${R}/.well-known/assetlinks.json | jq -r '.[].target.package_name'`).out).toEqual(['com.hollowmere.eats', 'com.hollowmere.drivers']);
  });

  it('v2 wants a token, but the old v1 API still hands out orders', () => {
    const s = session();
    expect(s.exec(`curl -s https://api.${R}/v2/orders/1001`).all).toContain('unauthorized');
    expect(s.exec(`curl -s https://legacy-api.${R}/v1/orders/1001`).all).toContain('"customer"');
    expect(s.exec(`dig m.${R}`).all).toContain('status: NXDOMAIN');
  });

  it('leaked-keys.txt must hold the secret key and not the publishable one', () => {
    const good = session(lvl('keys-in-the-box'));
    good.exec('apkleaks -f hollowmere-eats-4.2.apk | grep SECRET > leaked-keys.txt');
    expect(good.run().completed).toEqual(['keys']);
    const bad = session(lvl('keys-in-the-box'));
    bad.exec('apkleaks -f hollowmere-eats-4.2.apk | grep PAYSTREAM > leaked-keys.txt');
    expect(bad.run().completed).toEqual([]);
  });

  it('rejects an app secret that is not an EXAMPLE value, or an app whose file is missing', () => {
    const bad = JSON.parse(JSON.stringify(world));
    bad.apps[0].secrets[0].value = 'paystream_pub_4f2a';
    expect(() => validateWorld(bad, 'test')).toThrow(/EXAMPLE/);
    const bad2 = JSON.parse(JSON.stringify(world));
    bad2.apps[0].file = 'missing.apk';
    expect(() => validateWorld(bad2, 'test')).toThrow();
  });
});
