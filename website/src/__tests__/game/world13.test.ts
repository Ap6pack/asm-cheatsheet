import { describe, it, expect } from 'vitest';
import { extractGameLevels, extractGameWorlds, validateWorld } from '../../lib/content/game';
import { createShellState, runCommand } from '../../lib/game/shell';
import { applyEvents, newRun } from '../../lib/game/level';
import type { ShellState } from '../../lib/game/shell';
import type { GameLevel } from '../../lib/game/types';

const world = extractGameWorlds().find((w) => w.id === 'saltmere')!;
const levels = extractGameLevels().filter((l) => l.world === 'saltmere');
const lvl = (slug: string) => levels.find((l) => l.slug === slug)!;
const R = 'saltmere.example';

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

const K = (host: string, rest: string) => `kubectl ${rest} --server https://${host}:6443 --insecure-skip-tls-verify`;

describe('World 13: Saltmere Analytics', () => {
  it('is the thirteenth world, with levels 73 to 78', () => {
    expect(world.order).toBe(13);
    expect(levels.map((l) => l.number)).toEqual([73, 74, 75, 76, 77, 78]);
  });

  it('kubectl: the production cluster refuses strangers but still shows its version', () => {
    const s = session(lvl('anyone-there'));
    const pods = s.exec(K(`k8s.${R}`, 'get pods -A'));
    expect(pods.all).toBe('Error from server (Forbidden): pods is forbidden: User "system:anonymous" cannot list resource "pods" in API group "" at the cluster scope');
    expect(pods.events).toContainEqual({ type: 'cluster', host: `k8s.${R}` });
    expect(s.exec(K(`k8s.${R}`, 'get secrets -n data')).all).toContain('in the namespace "data"');
    expect(s.exec(K(`k8s.${R}`, 'version')).out).toContain('Server Version: v1.29.4');
    expect(s.run().clusters[`k8s.${R}`]).toEqual(['version']);
  });

  it('kubectl: the dev cluster answers anyone, and needs TLS checks skipped and the right port', () => {
    const s = session(lvl('anyone-there'));
    const pods = s.exec(K(`k8s-dev.${R}`, 'get pods -A'));
    expect(pods.out[0]).toMatch(/^NAMESPACE\s+NAME\s+READY\s+STATUS\s+RESTARTS\s+AGE$/);
    expect(pods.out.some((l) => l.includes('warehouse-0'))).toBe(true);
    expect(s.exec(`kubectl get pods --server https://k8s-dev.${R}:6443`).all).toContain('certificate signed by unknown authority');
    expect(s.exec(`kubectl get pods --server https://k8s-dev.${R}:443 --insecure-skip-tls-verify`).all).toContain('was refused');
    expect(s.exec('kubectl get pods').all).toContain('localhost:8080 was refused');
    expect(s.exec(K(`k8s-dev.${R}`, 'delete pod warehouse-0 -n data')).all).toContain('only "kubectl version" and "kubectl get" are simulated');
  });

  it('kubectl prints secrets base64-encoded, and base64 -d decodes them', () => {
    const s = session(lvl('read-the-secrets'));
    const yaml = s.exec(K(`k8s-dev.${R}`, 'get secret warehouse-db -n data -o yaml'));
    expect(yaml.out).toContain(`  password: ${btoa('EXAMPLE-warehouse-db-pass-2291')}`);
    s.exec(K(`k8s-dev.${R}`, "get secret warehouse-db -n data -o jsonpath='{.data.password}'") + ' | base64 -d > db-password.txt');
    expect(s.run().completed).toEqual(expect.arrayContaining(['read', 'file']));
    expect(s.exec(K(`k8s-dev.${R}`, 'get secret nope -n data')).all).toContain('secrets "nope" not found');
  });

  it('crane lists and reads an open registry, and is refused by a private one', () => {
    const s = session(lvl('open-registry'));
    expect(s.exec(`crane catalog registry.${R}`).out).toEqual(['dashboard', 'ingest-worker', 'metrics-agent', 'warehouse-sync']);
    expect(s.exec(`crane ls registry.${R}/dashboard`).out).toEqual(['1.6.0', '2.0.0', '2.1.0']);
    const cfg = s.exec(`crane config registry.${R}/ingest-worker:1.8.2 | jq -r '.config.Env[]'`);
    expect(cfg.out).toContain('WAREHOUSE_API_TOKEN=EXAMPLE-warehouse-api-7d41');
    const priv = s.exec(`crane catalog cr.${R}`);
    expect(priv.all).toContain('UNAUTHORIZED: authentication required');
    expect(priv.events).toContainEqual({ type: 'image', host: `cr.${R}` });
    expect(s.exec(`crane config registry.${R}/dashboard:9.9.9`).all).toContain('MANIFEST_UNKNOWN');
    expect(s.exec(`crane delete registry.${R}/dashboard:1.6.0`).all).toContain('only crane catalog, ls, config and digest');
  });

  it('only the oldest dashboard tag still carries the SMTP password', () => {
    const s = session();
    for (const tag of ['2.0.0', '2.1.0']) expect(s.exec(`crane config registry.${R}/dashboard:${tag}`).all).not.toContain('SMTP_PASSWORD');
    expect(s.exec(`crane config registry.${R}/dashboard:1.6.0`).all).toContain('SMTP_PASSWORD=EXAMPLE-smtp-1f2e9a');
  });

  it("node-3's kubelet lists its pods to anyone; node-1's asks for credentials", () => {
    const s = session();
    expect(s.exec(`curl -sk https://node-3.${R}:10250/pods | jq -r '.items[].metadata.name'`).out).toEqual(['ingest-worker-6d8f9c7b5-x2kqp', 'metrics-agent-k7w2n']);
    expect(s.exec(`curl -sk https://node-1.${R}:10250/pods`).out).toEqual(['Unauthorized']);
  });

  it('rejects a cluster secret or an image credential without EXAMPLE', () => {
    const bad = JSON.parse(JSON.stringify(world));
    bad.clusters[1].secrets[0].data.password = 'hunter2';
    expect(() => validateWorld(bad, 'test')).toThrow(/EXAMPLE/);
    const bad2 = JSON.parse(JSON.stringify(world));
    bad2.registries[0].images[0].env.push('DB_PASSWORD=hunter2');
    expect(() => validateWorld(bad2, 'test')).toThrow(/looks like a credential/);
  });
});
