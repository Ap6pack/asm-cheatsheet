import fs from 'fs';
import path from 'path';
import { getContentDir } from './extractors';
import type { GameLevel, GameWorld, ObjectiveGoal } from '../game/types';
import { TOOL_CATALOG } from '../game/tools/catalog';

/**
 * Load and validate Shadow Hunt content: worlds (content/game/worlds/) and
 * levels (content/game/levels/NN-slug.json). Like the other extractors, a
 * problem throws with the file and field named, so `validate:content`
 * fails loudly.
 */

type Obj = Record<string, unknown>;

function checker(source: string) {
  const fail = (msg: string): never => {
    throw new Error(`Invalid game content in ${source}: ${msg}`);
  };
  const obj = (v: unknown, where: string): Obj =>
    typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Obj) : fail(`${where} must be an object`);
  const str = (o: Obj, key: string, where = ''): string =>
    typeof o[key] === 'string' && (o[key] as string).length > 0
      ? (o[key] as string)
      : fail(`${where}"${key}" must be a non-empty string`);
  const num = (o: Obj, key: string, where = ''): number =>
    typeof o[key] === 'number' && Number.isFinite(o[key]) ? (o[key] as number) : fail(`${where}"${key}" must be a number`);
  const arr = (o: Obj, key: string, where = ''): unknown[] =>
    Array.isArray(o[key]) ? (o[key] as unknown[]) : fail(`${where}"${key}" must be an array`);
  const strArr = (o: Obj, key: string, where = ''): string[] => {
    const a = arr(o, key, where);
    if (!a.every((x) => typeof x === 'string' && x.length > 0)) fail(`${where}"${key}" must hold non-empty strings`);
    return a as string[];
  };
  return { fail, obj, str, num, arr, strArr };
}

const DOC_IP = /^(192\.0\.2|198\.51\.100|203\.0\.113)\.\d{1,3}$/;

export function validateWorld(data: unknown, source: string, expectedId?: string): GameWorld {
  const c = checker(source);
  const w = c.obj(data, 'world');
  const id = c.str(w, 'id');
  if (expectedId && id !== expectedId) c.fail(`"id" is "${id}" but the filename is "${expectedId}.json"`);
  c.str(w, 'name');
  c.str(w, 'tagline');
  const root = c.str(w, 'rootDomain');
  if (!root.endsWith('.example')) c.fail(`"rootDomain" must use the reserved .example TLD (RFC 2606)`);
  if (w.fictional !== true) c.fail('"fictional" must be true');
  if (Number.isNaN(Date.parse(c.str(w, 'clock')))) c.fail('"clock" must be an ISO date');
  const files = c.obj(w.files, '"files"');
  for (const [name, content] of Object.entries(files)) {
    if (typeof content !== 'string') c.fail(`files["${name}"] must be a string`);
    if (!/^[A-Za-z0-9._-]+$/.test(name)) c.fail(`files["${name}"] must be a plain file name`);
  }
  const checkIps = (ips: unknown, where: string) => {
    if (ips === undefined) return;
    if (!Array.isArray(ips) || !ips.every((ip) => typeof ip === 'string' && DOC_IP.test(ip))) {
      c.fail(`${where} must list documentation addresses (RFC 5737: 192.0.2.x, 198.51.100.x, 203.0.113.x)`);
    }
  };
  checkIps(c.obj(w.apex, '"apex"').a, 'apex.a');
  const names = new Set<string>();
  c.arr(w, 'hosts').forEach((raw, i) => {
    const h = c.obj(raw, `hosts[${i}]`);
    const name = c.str(h, 'name', `hosts[${i}].`);
    if (!name.endsWith(`.${root}`)) c.fail(`hosts[${i}].name "${name}" must be under ${root}`);
    if (names.has(name)) c.fail(`host "${name}" is listed twice`);
    names.add(name);
    const dns = c.obj(h.dns, `${name}.dns`);
    checkIps(dns.a, `${name}.dns.a`);
    checkIps(dns.targetA, `${name}.dns.targetA`);
    if (dns.cname && !dns.targetA) c.fail(`${name}: a CNAME needs targetA`);
    if (h.http !== undefined) {
      const http = c.obj(h.http, `${name}.http`);
      if (http.scheme !== 'http' && http.scheme !== 'https') c.fail(`${name}.http.scheme must be http or https`);
      c.num(http, 'status', `${name}.http.`);
      c.str(http, 'title', `${name}.http.`);
    }
    if (dns.cname && !h.vendor) c.fail(`${name}: a host that CNAMEs to a third party needs "vendor" (the scope guard uses it)`);
  });
  return data as GameWorld;
}

const GOALS = ['read', 'discover', 'probe', 'resolve', 'scan', 'pipeline', 'file', 'calls'];

export function validateLevel(
  data: unknown,
  source: string,
  worlds: GameWorld[],
  expected?: { slug: string; number: number }
): GameLevel {
  const c = checker(source);
  const l = c.obj(data, 'level');
  const slug = c.str(l, 'slug');
  const number = c.num(l, 'number');
  if (expected && (slug !== expected.slug || number !== expected.number)) {
    c.fail(`slug/number (${number}, "${slug}") don't match the filename (NN-slug.json)`);
  }
  for (const key of ['title', 'tagline', 'briefing', 'debrief']) c.str(l, key);
  const world = worlds.find((w) => w.id === c.str(l, 'world'));
  if (!world) return c.fail(`"world" "${l.world}" doesn't match a file in content/game/worlds/`);
  const hostNames = new Set(world.hosts.map((h) => h.name));
  const host = (name: string, where: string) => {
    if (!hostNames.has(name)) c.fail(`${where}: "${name}" isn't a host in world "${world.id}"`);
  };
  const known = new Set(TOOL_CATALOG.filter((t) => !t.basic).map((t) => t.name));
  const tools = c.strArr(l, 'tools');
  for (const t of tools) if (!known.has(t)) c.fail(`"tools": unknown tool "${t}"`);
  if (l.unlocks !== undefined) {
    for (const t of c.strArr(l, 'unlocks')) if (!tools.includes(t)) c.fail(`"unlocks": "${t}" must also be in "tools"`);
  }
  if (l.files !== undefined) {
    for (const [k, v] of Object.entries(c.obj(l.files, '"files"'))) {
      if (typeof v !== 'string') c.fail(`files["${k}"] must be a string`);
    }
  }
  if (c.num(l, 'par') < 1) c.fail('"par" must be at least 1');
  if (l.startWith !== undefined) c.strArr(l, 'startWith').forEach((h) => host(h, 'startWith'));

  const ids = new Set<string>();
  const objectives = c.arr(l, 'objectives');
  if (objectives.length === 0) c.fail('"objectives" must not be empty');
  objectives.forEach((raw, i) => {
    const where = `objectives[${i}].`;
    const o = c.obj(raw, `objectives[${i}]`);
    const id = c.str(o, 'id', where);
    if (ids.has(id)) c.fail(`objective id "${id}" is used twice`);
    ids.add(id);
    c.str(o, 'text', where);
    c.str(o, 'hint', where);
    c.num(o, 'xp', where);
    const g = c.obj(o.goal, `${where}goal`) as ObjectiveGoal & Obj;
    if (!GOALS.includes(g.type as string)) c.fail(`${where}goal.type "${g.type}" is not one of ${GOALS.join(', ')}`);
    if (g.type === 'discover' || g.type === 'probe' || g.type === 'resolve') {
      c.strArr(g, 'hosts', `${where}goal.`).forEach((h) => host(h, `${where}goal`));
    }
    if (g.type === 'scan') host(c.str(g, 'host', `${where}goal.`), `${where}goal`);
    if (g.type === 'calls' && !Array.isArray(l.calls)) c.fail(`${where}goal "calls" needs a "calls" list`);
  });

  const calls = l.calls === undefined ? [] : c.arr(l, 'calls');
  calls.forEach((raw, i) => {
    const where = `calls[${i}].`;
    const k = c.obj(raw, `calls[${i}]`);
    host(c.str(k, 'host', where), `calls[${i}]`);
    if (k.verdict !== 'finding' && k.verdict !== 'fine') c.fail(`${where}verdict must be "finding" or "fine"`);
    if (!['discover', 'probe', 'resolve', 'scan'].includes(k.after as string)) c.fail(`${where}after is invalid`);
    c.str(k, 'why', where);
    c.num(k, 'xp', where);
  });

  if (l.race !== undefined) {
    const steps = c.arr(c.obj(l.race, '"race"'), 'steps', 'race.');
    let last = 0;
    steps.forEach((raw, i) => {
      const s = c.obj(raw, `race.steps[${i}]`);
      const at = c.num(s, 'at', `race.steps[${i}].`);
      if (at <= last) c.fail(`race.steps[${i}].at must be greater than the step before`);
      last = at;
      c.str(s, 'text', `race.steps[${i}].`);
      if (s.exploits !== undefined) host(c.str(s, 'exploits', `race.steps[${i}].`), `race.steps[${i}]`);
    });
  }

  if (c.strArr(l, 'solution').length === 0) c.fail('"solution" must not be empty');
  c.arr(l, 'learnMore').forEach((raw, i) => {
    const m = c.obj(raw, `learnMore[${i}]`);
    c.str(m, 'label', `learnMore[${i}].`);
    if (!c.str(m, 'href', `learnMore[${i}].`).startsWith('/')) c.fail(`learnMore[${i}].href must be an internal path`);
  });
  return data as GameLevel;
}

function readJson(file: string, source: string): unknown {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf-8'));
  } catch (err) {
    throw new Error(`Invalid game content in ${source}: not valid JSON (${(err as Error).message})`);
  }
}

export function extractGameWorlds(): GameWorld[] {
  const dir = path.join(getContentDir(), 'game', 'worlds');
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .sort()
    .map((f) => validateWorld(readJson(path.join(dir, f), `game/worlds/${f}`), `game/worlds/${f}`, f.replace(/\.json$/, '')));
}

export function extractGameLevels(worlds: GameWorld[] = extractGameWorlds()): GameLevel[] {
  const dir = path.join(getContentDir(), 'game', 'levels');
  if (!fs.existsSync(dir)) return [];
  const levels = fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .sort()
    .map((f) => {
      const m = /^(\d+)-([a-z0-9-]+)\.json$/.exec(f);
      if (!m) throw new Error(`Invalid game content in game/levels/${f}: name it NN-slug.json`);
      return validateLevel(readJson(path.join(dir, f), `game/levels/${f}`), `game/levels/${f}`, worlds, {
        number: Number(m[1]),
        slug: m[2],
      });
    });
  levels.forEach((l, i) => {
    if (l.number !== i + 1) throw new Error(`Invalid game content: level numbers must run 1, 2, 3… (found ${l.number} at position ${i + 1})`);
  });
  return levels;
}
