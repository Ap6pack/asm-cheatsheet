import fs from 'fs';
import path from 'path';
import { getContentDir } from './extractors';
import type { GameLevel, GameWorld, ObjectiveGoal } from '../game/types';
import { TOOL_CATALOG } from '../game/tools/catalog';
import { inCidr, parseCidr } from '../game/world';
import { decodeJwt } from '../game/tools/jwt';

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
/** RFC 1918 private space, allowed only for hosts marked `internal`. */
const PRIVATE_IP = /^(10\.\d{1,3}|172\.(1[6-9]|2\d|3[01])|192\.168)\.\d{1,3}\.\d{1,3}$/;
const TLS_PROTOCOLS = ['SSLv2', 'SSLv3', 'TLS 1', 'TLS 1.1', 'TLS 1.2', 'TLS 1.3'];

export function validateWorld(data: unknown, source: string, expectedId?: string): GameWorld {
  const c = checker(source);
  const w = c.obj(data, 'world');
  const id = c.str(w, 'id');
  if (expectedId && id !== expectedId) c.fail(`"id" is "${id}" but the filename is "${expectedId}.json"`);
  if (!Number.isInteger(w.order) || (w.order as number) < 1) c.fail('"order" must be a whole number from 1 (World 1, World 2…)');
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
  const ownedRoots = [root];
  if (w.otherRoots !== undefined) {
    c.arr(w, 'otherRoots').forEach((raw, i) => {
      const r = c.obj(raw, `otherRoots[${i}]`);
      const domain = c.str(r, 'domain', `otherRoots[${i}].`);
      if (!domain.endsWith('.example')) c.fail(`otherRoots[${i}].domain must use the reserved .example TLD (RFC 2606)`);
      if (ownedRoots.includes(domain)) c.fail(`otherRoots[${i}].domain "${domain}" is listed twice`);
      ownedRoots.push(domain);
      checkIps(c.obj(r.apex, `otherRoots[${i}].apex`).a, `otherRoots[${i}].apex.a`);
      if (r.registeredTo !== undefined) c.str(r, 'registeredTo', `otherRoots[${i}].`);
      if (r.lapsed !== undefined && typeof r.lapsed !== 'boolean') c.fail(`otherRoots[${i}].lapsed must be true or false`);
      if (r.lapsed && r.registeredTo !== undefined) c.fail(`otherRoots[${i}]: a lapsed domain isn't registered to anyone, so it can't have "registeredTo"`);
    });
  }
  if (w.whois !== undefined) {
    for (const [domain, raw] of Object.entries(c.obj(w.whois, '"whois"'))) {
      const where = `whois["${domain}"]`;
      if (!ownedRoots.includes(domain)) c.fail(`${where}: whois records are for the world's root domains (rootDomain or otherRoots)`);
      const r = c.obj(raw, where);
      c.str(r, 'registrar', `${where}.`);
      c.str(r, 'registrant', `${where}.`);
      c.str(r, 'country', `${where}.`);
      const lapsed = (w.otherRoots as Obj[] | undefined)?.find((o) => o.domain === domain)?.lapsed;
      if (lapsed) c.fail(`${where}: "${domain}" has lapsed, so whois has no record for it`);
      for (const k of ['created', 'expires', ...(r.updated !== undefined ? ['updated'] : [])]) {
        if (!/^\d{4}-\d{2}-\d{2}/.test(c.str(r, k, `${where}.`)) || Number.isNaN(Date.parse(r[k] as string))) c.fail(`${where}.${k} must be an ISO date`);
      }
      if (r.ns !== undefined) c.strArr(r, 'ns', `${where}.`);
    }
  }
  const underOwned = (name: string) => ownedRoots.some((r) => name === r || name.endsWith(`.${r}`));
  const apex = c.obj(w.apex, '"apex"');
  checkIps(apex.a, 'apex.a');
  const checkDmarc = (a: Obj, where: string) => {
    if (a.dmarc !== undefined && !(typeof a.dmarc === 'string' && a.dmarc.startsWith('v=DMARC1;'))) c.fail(`${where}.dmarc must be a DMARC record starting "v=DMARC1;"`);
  };
  checkDmarc(apex, 'apex');
  (w.otherRoots as Obj[] | undefined)?.forEach((r, i) => checkDmarc(r.apex as Obj, `otherRoots[${i}].apex`));
  if (apex.wildcard !== undefined) {
    const wild = c.obj(apex.wildcard, 'apex.wildcard');
    checkIps(wild.a, 'apex.wildcard.a');
    if (!Array.isArray(wild.a) || wild.a.length === 0) c.fail('apex.wildcard.a must list at least one address');
  }
  const DOC_RANGES = ['192.0.2.0/24', '198.51.100.0/24', '203.0.113.0/24'];
  if (w.netblocks !== undefined) {
    c.arr(w, 'netblocks').forEach((raw, i) => {
      const b = c.obj(raw, `netblocks[${i}]`);
      const asn = c.str(b, 'asn', `netblocks[${i}].`);
      const n = Number(/^AS(\d+)$/.exec(asn)?.[1]);
      if (!(n >= 64496 && n <= 64511)) c.fail(`netblocks[${i}].asn must be a documentation ASN (RFC 5398: AS64496–AS64511)`);
      c.str(b, 'org', `netblocks[${i}].`);
      const cidr = c.str(b, 'cidr', `netblocks[${i}].`);
      const range = parseCidr(cidr);
      if (!range || !DOC_RANGES.some((d) => inCidr(cidr.split('/')[0], d))) c.fail(`netblocks[${i}].cidr must be a CIDR inside the RFC 5737 ranges`);
    });
  }
  if (w.providers !== undefined) {
    c.arr(w, 'providers').forEach((raw, i) => {
      const p = c.obj(raw, `providers[${i}]`);
      c.str(p, 'name', `providers[${i}].`);
      if (!['cdn', 'cloud', 'waf'].includes(p.type as string)) c.fail(`providers[${i}].type must be cdn, cloud or waf`);
      const cidr = c.str(p, 'cidr', `providers[${i}].`);
      if (!parseCidr(cidr) || !DOC_RANGES.some((d) => inCidr(cidr.split('/')[0], d))) c.fail(`providers[${i}].cidr must be a CIDR inside the RFC 5737 ranges`);
    });
  }
  if (w.days !== undefined && !(Number.isInteger(w.days) && (w.days as number) > 0 && (w.days as number) <= 14)) c.fail('"days" must be a whole number of days from 1 to 14');
  const SEVERITIES = ['info', 'low', 'medium', 'high', 'critical'];
  const names = new Set<string>();
  c.arr(w, 'hosts').forEach((raw, i) => {
    const h = c.obj(raw, `hosts[${i}]`);
    const name = c.str(h, 'name', `hosts[${i}].`);
    if (h.cloud !== undefined) {
      const cloud = c.obj(h.cloud, `${name}.cloud`);
      const suffix = { aws: '.s3.amazonaws.com', azure: '.blob.core.windows.net', gcp: '.storage.googleapis.com' }[cloud.provider as string];
      if (!suffix) c.fail(`${name}.cloud.provider must be aws, azure or gcp`);
      else if (!name.endsWith(suffix) || !/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(name.slice(0, -suffix.length))) c.fail(`${name}: a ${cloud.provider} bucket's name must be <bucket>${suffix}`);
      if (cloud.access !== 'public' && cloud.access !== 'private') c.fail(`${name}.cloud.access must be public or private`);
      if (cloud.files !== undefined) c.strArr(cloud, 'files', `${name}.cloud.`);
      if (cloud.provider === 'azure' && cloud.access === 'public' && typeof cloud.container !== 'string') c.fail(`${name}.cloud.container must name the open container`);
      if (!h.vendor) c.fail(`${name}: a bucket needs "vendor" (the cloud provider) so the scope guard refuses active scans of it`);
    } else if (!ownedRoots.some((r) => name.endsWith(`.${r}`))) c.fail(`hosts[${i}].name "${name}" must be under ${ownedRoots.join(' or ')}`);
    if (names.has(name)) c.fail(`host "${name}" is listed twice`);
    names.add(name);
    const dns = c.obj(h.dns, `${name}.dns`);
    if (h.internal === true) {
      if (!Array.isArray(dns.a) || !dns.a.every((ip) => typeof ip === 'string' && PRIVATE_IP.test(ip))) c.fail(`${name}.dns.a: an internal host must list RFC 1918 addresses`);
      if (h.http || h.ports || h.passiveDns || h.certificates) c.fail(`${name}: an internal host can't be reached or seen by passive sources (no http, ports, passiveDns or certificates)`);
    } else checkIps(dns.a, `${name}.dns.a`);
    if (h.delegation !== undefined) {
      const d = c.obj(h.delegation, `${name}.delegation`);
      c.strArr(d, 'ns', `${name}.delegation.`);
      c.str(d, 'provider', `${name}.delegation.`);
      if (typeof d.dangling !== 'boolean') c.fail(`${name}.delegation.dangling must be true or false`);
      if (d.dangling && (dns.a || dns.cname || h.http)) c.fail(`${name}: a dangling delegation can't resolve or serve anything`);
    }
    if (h.indexed !== undefined) {
      const ix = c.obj(h.indexed, `${name}.indexed`);
      if (Number.isNaN(Date.parse(c.str(ix, 'lastSeen', `${name}.indexed.`)))) c.fail(`${name}.indexed.lastSeen must be an ISO date`);
      if (ix.vulns !== undefined && !c.strArr(ix, 'vulns', `${name}.indexed.`).every((v) => /^CVE-\d{4}-\d{4,}$/.test(v))) c.fail(`${name}.indexed.vulns must be CVE ids`);
      if (h.internal || h.vendor) c.fail(`${name}.indexed: shodan only indexes the organisation's own public hosts`);
    }
    if (h.tlsProtocols !== undefined) {
      const protos = c.strArr(h, 'tlsProtocols', `${name}.`);
      if (!protos.every((p) => TLS_PROTOCOLS.includes(p))) c.fail(`${name}.tlsProtocols must hold ${TLS_PROTOCOLS.join(', ')}`);
      if (!h.http || (h.http as Obj).scheme !== 'https') c.fail(`${name}.tlsProtocols needs an https service`);
    }
    if (h.axfr !== undefined && (typeof h.axfr !== 'boolean' || ![apex, ...((w.otherRoots as Obj[] | undefined) ?? []).map((r) => r.apex as Obj)].some((a) => Array.isArray(a.ns) && a.ns.includes(name)))) {
      c.fail(`${name}.axfr: the host must be one of a zone's nameservers (apex "ns")`);
    }
    checkIps(dns.targetA, `${name}.dns.targetA`);
    if (dns.cname && !dns.targetA) c.fail(`${name}: a CNAME needs targetA`);
    if (h.http !== undefined) {
      const http = c.obj(h.http, `${name}.http`);
      if (http.scheme !== 'http' && http.scheme !== 'https') c.fail(`${name}.http.scheme must be http or https`);
      c.num(http, 'status', `${name}.http.`);
      c.str(http, 'title', `${name}.http.`);
      if (http.port !== undefined && !(Number.isInteger(http.port) && (http.port as number) > 0 && (http.port as number) < 65536)) {
        c.fail(`${name}.http.port must be a port number`);
      }
      if (http.catchAll !== undefined && typeof http.catchAll !== 'boolean') c.fail(`${name}.http.catchAll must be true or false`);
      if (http.favicon !== undefined && !(Number.isInteger(http.favicon) && (http.favicon as number) >= -2147483648 && (http.favicon as number) <= 2147483647)) {
        c.fail(`${name}.http.favicon must be a signed 32-bit integer (an mmh3 hash)`);
      }
    }
    const checkScripts = (list: unknown, where: string) => {
      if (list === undefined) return;
      if (!Array.isArray(list)) return c.fail(`${where} must be a list`);
      list.forEach((raw, j) => {
        const sc = c.obj(raw, `${where}[${j}]`);
        const src = c.str(sc, 'src', `${where}[${j}].`);
        if (!/^(https?:\/\/|\/)/.test(src)) c.fail(`${where}[${j}].src must be an http(s) URL or a path starting "/"`);
        if (sc.integrity !== undefined && !/^sha(256|384|512)-[A-Za-z0-9+/=]+$/.test(c.str(sc, 'integrity', `${where}[${j}].`))) c.fail(`${where}[${j}].integrity must look like "sha384-<base64>"`);
      });
      if (!h.http) c.fail(`${name} has scripts but no http service`);
    };
    checkScripts(h.scripts, `${name}.scripts`);
    for (const key of ['links', 'jsLinks']) {
      if (h[key] === undefined) continue;
      for (const url of c.strArr(h, key, `${name}.`)) {
        if (!/^https?:\/\//.test(url)) c.fail(`${name}.${key}: "${url}" must be an http(s) URL`);
      }
      if (!h.http) c.fail(`${name} has ${key} but no http service to crawl`);
    }
    if (h.findings !== undefined) {
      c.arr(h, 'findings', `${name}.`).forEach((raw, j) => {
        const f = c.obj(raw, `${name}.findings[${j}]`);
        c.str(f, 'id', `${name}.findings[${j}].`);
        if (!SEVERITIES.includes(f.severity as string)) c.fail(`${name}.findings[${j}].severity must be one of ${SEVERITIES.join(', ')}`);
        c.strArr(f, 'tags', `${name}.findings[${j}].`);
        if (!h.http) c.fail(`${name} has findings but no http service for nuclei to scan`);
      });
    }
    if (h.paths !== undefined) {
      for (const [p, raw] of Object.entries(c.obj(h.paths, `${name}.paths`))) {
        if (!p.startsWith('/') || p === '/') c.fail(`${name}.paths: "${p}" must be a path other than "/"`);
        const page = c.obj(raw, `${name}.paths["${p}"]`);
        c.num(page, 'status', `${name}.paths["${p}"].`);
        if (typeof page.body !== 'string') c.fail(`${name}.paths["${p}"].body must be a string`);
        if (page.location !== undefined && (typeof page.location !== 'string' || !/^3\d\d$/.test(String(page.status)))) c.fail(`${name}.paths["${p}"].location must be a string, on a 3xx redirect`);
      }
    }
    for (const key of ['since', 'until']) {
      if (h[key] === undefined) continue;
      if (!Number.isInteger(h[key]) || (h[key] as number) < 0 || (h[key] as number) > ((w.days as number) ?? 0)) c.fail(`${name}.${key} must be a day within the world's "days"`);
    }
    if (h.timeline !== undefined) {
      c.arr(h, 'timeline', `${name}.`).forEach((raw, j) => {
        const t = c.obj(raw, `${name}.timeline[${j}]`);
        const day = c.num(t, 'day', `${name}.timeline[${j}].`);
        if (!Number.isInteger(day) || day < 1 || day > ((w.days as number) ?? 0)) c.fail(`${name}.timeline[${j}].day must be a day within the world's "days"`);
        const extra = Object.keys(t).filter((k) => !['day', 'http', 'ports', 'findings', 'paths', 'scripts'].includes(k));
        if (extra.length) c.fail(`${name}.timeline[${j}] can only change http, ports, findings, paths or scripts (not ${extra.join(', ')})`);
        checkScripts(t.scripts, `${name}.timeline[${j}].scripts`);
      });
    }
    if (h.takeover !== undefined && (!dns.cname || typeof h.takeover !== 'string')) c.fail(`${name}.takeover needs a CNAME (it names the service the dangling CNAME points at)`);
    const lapsedRoot = (w.otherRoots as Obj[] | undefined)?.find((o) => o.lapsed && (name === o.domain || name.endsWith(`.${o.domain}`)));
    if (lapsedRoot && !dns.nxdomain) c.fail(`${name} is under ${lapsedRoot.domain}, which has lapsed, so its DNS must be nxdomain`);
    if (dns.cname && !h.vendor) c.fail(`${name}: a host that CNAMEs to a third party needs "vendor" (the scope guard uses it)`);
  });
  if (w.apps !== undefined) {
    const files = c.obj(w.files, '"files"');
    c.arr(w, 'apps').forEach((raw, i) => {
      const where = `apps[${i}]`;
      const app = c.obj(raw, where);
      const file = c.str(app, 'file', `${where}.`);
      if (!file.endsWith('.apk') || typeof files[file] !== 'string') c.fail(`${where}.file must name an .apk in "files"`);
      if (!/^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/.test(c.str(app, 'package', `${where}.`))) c.fail(`${where}.package must be an Android package name such as com.example.app`);
      c.str(app, 'version', `${where}.`);
      c.strArr(app, 'urls', `${where}.`).forEach((u) => { if (!/^https?:\/\//.test(u)) c.fail(`${where}.urls: "${u}" must be an http(s) URL`); });
      if (app.ips !== undefined) c.strArr(app, 'ips', `${where}.`);
      if (app.secrets !== undefined) {
        c.arr(app, 'secrets', `${where}.`).forEach((rs, j) => {
          const sec = c.obj(rs, `${where}.secrets[${j}]`);
          c.str(sec, 'name', `${where}.secrets[${j}].`);
          if (!c.str(sec, 'value', `${where}.secrets[${j}].`).includes('EXAMPLE')) c.fail(`${where}.secrets[${j}].value must contain "EXAMPLE" so it can never be a real credential`);
        });
      }
    });
  }
  if (w.people !== undefined) {
    c.arr(w, 'people').forEach((raw, i) => {
      const p = c.obj(raw, `people[${i}]`);
      const email = c.str(p, 'email', `people[${i}].`);
      if (!underOwned(email.split('@')[1] ?? '')) c.fail(`people[${i}].email must be an address at ${ownedRoots.join(' or ')}`);
      c.str(p, 'source', `people[${i}].`);
    });
  }
  if (w.archive !== undefined) {
    for (const url of c.strArr(w, 'archive')) {
      const host = url.replace(/^https?:\/\//, '').replace(/[/:?#].*$/, '');
      if (!/^https?:\/\//.test(url) || !underOwned(host)) c.fail(`archive: "${url}" must be an http(s) URL under ${ownedRoots.join(' or ')}`);
    }
  }
  if (w.cloudAccounts !== undefined) {
    c.arr(w, 'cloudAccounts').forEach((raw, i) => {
      const where = `cloudAccounts[${i}]`;
      const a = c.obj(raw, where);
      if (!['aws', 'azure', 'gcp'].includes(a.provider as string)) c.fail(`${where}.provider must be aws, azure or gcp`);
      c.str(a, 'id', `${where}.`);
      for (const host of c.strArr(a, 'hosts', `${where}.`)) if (!names.has(host)) c.fail(`${where}.hosts: "${host}" isn't a host in this world`);
      checkIps(c.strArr(a, 'ips', `${where}.`), `${where}.ips`);
    });
  }
  if (w.repos !== undefined) {
    c.arr(w, 'repos').forEach((raw, i) => {
      const where = `repos[${i}]`;
      const r = c.obj(raw, where);
      const url = c.str(r, 'url', `${where}.`);
      const repoHost = c.str(r, 'host', `${where}.`);
      if (!names.has(repoHost)) c.fail(`${where}.host "${repoHost}" isn't a host in this world`);
      if (!url.startsWith(`https://${repoHost}/`)) c.fail(`${where}.url must be served by its host (https://${repoHost}/...)`);
      c.arr(r, 'secrets', `${where}.`).forEach((rawS, j) => {
        const sw = `${where}.secrets[${j}]`;
        const s = c.obj(rawS, sw);
        for (const key of ['detector', 'raw', 'file', 'commit', 'email', 'timestamp']) c.str(s, key, `${sw}.`);
        c.num(s, 'line', `${sw}.`);
        if (typeof s.verified !== 'boolean') c.fail(`${sw}.verified must be true or false`);
        if (!/EXAMPLE/.test(s.raw as string)) c.fail(`${sw}.raw must contain "EXAMPLE" so it can never be a real credential`);
        // Real key formats trip secret scanners such as GitHub push protection, even when fake.
        if (/T3BlbkFJ|ghp_[A-Za-z0-9]{36}|xox[bp]-\d/.test(s.raw as string)) c.fail(`${sw}.raw must not imitate a real key format; keep it obviously fake`);
        if (s.reveals !== undefined && !names.has(c.str(s, 'reveals', `${sw}.`))) c.fail(`${sw}.reveals "${s.reveals}" isn't a host in this world`);
      });
      if (r.workflows !== undefined) {
        c.arr(r, 'workflows', `${where}.`).forEach((rawW, j) => {
          const ww = `${where}.workflows[${j}]`;
          const wf = c.obj(rawW, ww);
          if (!/^[\w.-]+\.ya?ml$/.test(c.str(wf, 'file', `${ww}.`))) c.fail(`${ww}.file must be a .yml file name under .github/workflows/`);
          c.arr(wf, 'findings', `${ww}.`).forEach((rawF, k) => {
            const fw = `${ww}.findings[${k}]`;
            const f = c.obj(rawF, fw);
            if (!ZIZMOR_AUDITS.includes(c.str(f, 'audit', `${fw}.`))) c.fail(`${fw}.audit must be one of ${ZIZMOR_AUDITS.join(', ')}`);
            if (!['informational', 'low', 'medium', 'high'].includes(c.str(f, 'severity', `${fw}.`))) c.fail(`${fw}.severity must be informational, low, medium or high`);
            if (!['low', 'medium', 'high'].includes(c.str(f, 'confidence', `${fw}.`))) c.fail(`${fw}.confidence must be low, medium or high`);
            c.num(f, 'line', `${fw}.`);
            c.str(f, 'code', `${fw}.`);
            c.str(f, 'note', `${fw}.`);
          });
        });
      }
    });
  }
  const credentialish = /PASSWORD|SECRET|TOKEN|KEY|CREDENTIAL/i;
  if (w.clusters !== undefined) {
    c.arr(w, 'clusters').forEach((raw, i) => {
      const where = `clusters[${i}]`;
      const cl = c.obj(raw, where);
      const h = c.str(cl, 'host', `${where}.`);
      if (!names.has(h)) c.fail(`${where}.host "${h}" isn't a host in this world`);
      c.num(cl, 'port', `${where}.`);
      if (!/^v1\.\d+\.\d+$/.test(c.str(cl, 'version', `${where}.`))) c.fail(`${where}.version must look like v1.29.4`);
      if (cl.anonymous !== 'forbidden' && cl.anonymous !== 'admin') c.fail(`${where}.anonymous must be "forbidden" or "admin"`);
      const ns = c.strArr(cl, 'namespaces', `${where}.`);
      c.arr(cl, 'pods', `${where}.`).forEach((rp, j) => {
        const pod = c.obj(rp, `${where}.pods[${j}]`);
        for (const key of ['name', 'namespace', 'image', 'status']) c.str(pod, key, `${where}.pods[${j}].`);
        if (!ns.includes(pod.namespace as string)) c.fail(`${where}.pods[${j}].namespace "${pod.namespace}" isn't in namespaces`);
      });
      c.arr(cl, 'secrets', `${where}.`).forEach((rs, j) => {
        const sw = `${where}.secrets[${j}]`;
        const sec = c.obj(rs, sw);
        c.str(sec, 'name', `${sw}.`);
        if (!ns.includes(c.str(sec, 'namespace', `${sw}.`))) c.fail(`${sw}.namespace "${sec.namespace}" isn't in namespaces`);
        for (const [k, v] of Object.entries(c.obj(sec.data, `${sw}.data`))) {
          if (typeof v !== 'string' || !v.includes('EXAMPLE')) c.fail(`${sw}.data.${k} must be a string containing "EXAMPLE"`);
        }
      });
    });
  }
  if (w.registries !== undefined) {
    c.arr(w, 'registries').forEach((raw, i) => {
      const where = `registries[${i}]`;
      const reg = c.obj(raw, where);
      const h = c.str(reg, 'host', `${where}.`);
      if (!names.has(h)) c.fail(`${where}.host "${h}" isn't a host in this world`);
      if (typeof reg.anonymous !== 'boolean') c.fail(`${where}.anonymous must be true or false`);
      c.arr(reg, 'images', `${where}.`).forEach((ri, j) => {
        const iw = `${where}.images[${j}]`;
        const img = c.obj(ri, iw);
        c.str(img, 'repo', `${iw}.`);
        c.str(img, 'tag', `${iw}.`);
        c.str(img, 'created', `${iw}.`);
        c.strArr(img, 'cmd', `${iw}.`);
        for (const e of c.strArr(img, 'env', `${iw}.`)) {
          const [k, ...rest] = e.split('=');
          if (!rest.length) c.fail(`${iw}.env "${e}" must be KEY=value`);
          if (credentialish.test(k) && !rest.join('=').includes('EXAMPLE')) c.fail(`${iw}.env ${k} looks like a credential, so its value must contain "EXAMPLE"`);
        }
      });
    });
  }
  if (w.tokens !== undefined) {
    const hostsByName = new Map((w.hosts as GameWorld['hosts']).map((h) => [h.name, h]));
    c.arr(w, 'tokens').forEach((raw, i) => {
      const where = `tokens[${i}]`;
      const t = c.obj(raw, where);
      const h = c.str(t, 'host', `${where}.`);
      const token = c.str(t, 'token', `${where}.`);
      const hh = hostsByName.get(h);
      if (!hh) return c.fail(`${where}.host "${h}" isn't a host in this world`);
      const bodies = [hh.http?.body ?? '', ...Object.values(hh.paths ?? {}).map((p) => p.body)];
      if (!bodies.some((b) => b.includes(token))) c.fail(`${where}.token doesn't appear in the body or any path of "${h}"`);
      const d = decodeJwt(token);
      if ('error' in d) return c.fail(`${where}.token: ${d.error}`);
      if (typeof d.header.alg !== 'string') c.fail(`${where}.token's header needs an "alg"`);
      if (typeof d.claims.sub !== 'string') c.fail(`${where}.token's claims need a "sub"`);
      if (!token.split('.')[2].includes('EXAMPLE')) c.fail(`${where}.token's signature segment must contain "EXAMPLE", so it can't pass for a real one`);
    });
  }
  if (w.packages !== undefined) {
    c.arr(w, 'packages').forEach((raw, i) => {
      const where = `packages[${i}]`;
      const pkg = c.obj(raw, where);
      if (!/^(@[a-z0-9-]+\/)?[a-z0-9][a-z0-9._-]*$/.test(c.str(pkg, 'name', `${where}.`))) c.fail(`${where}.name must be an npm package name, such as left-pad or @scope/name`);
      if (!/^\d+\.\d+\.\d+$/.test(c.str(pkg, 'version', `${where}.`))) c.fail(`${where}.version must be x.y.z`);
      c.str(pkg, 'description', `${where}.`);
      c.str(pkg, 'maintainer', `${where}.`);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(c.str(pkg, 'published', `${where}.`))) c.fail(`${where}.published must be a date (YYYY-MM-DD)`);
    });
  }
  if (w.env !== undefined) {
    for (const [k, v] of Object.entries(c.obj(w.env, '"env"'))) {
      if (!/^[A-Z][A-Z0-9_]*$/.test(k) || typeof v !== 'string') c.fail(`env.${k} must be an upper-case variable name with a string value`);
      if (/TOKEN|SECRET|KEY|PASSWORD/.test(k) && !(v as string).includes('EXAMPLE')) c.fail(`env.${k} looks like a credential, so its value must contain "EXAMPLE"`);
    }
  }
  return data as GameWorld;
}

const VIAS = ['passive', 'ct', 'ptr', 'crawl', 'leak', 'tls', 'archive', 'cloud', 'search', 'inventory', 'brute', 'axfr', 'harvest', 'app'];
const ZIZMOR_AUDITS = ['dangerous-triggers', 'template-injection', 'known-vulnerable-actions', 'excessive-permissions', 'artipacked'];
const GOALS = ['jwt', 'cluster', 'image', 'audit', 'package', 'whois', 'index', 'record', 'alert', 'day', 'cron', 'read', 'discover', 'probe', 'resolve', 'scan', 'pipeline', 'file', 'calls', 'vuln', 'fetch', 'wildcard', 'secret', 'tls'];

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
  const levelFiles = l.files === undefined ? {} : c.obj(l.files, '"files"');
  for (const [k, v] of Object.entries(levelFiles)) {
    if (typeof v !== 'string') c.fail(`files["${k}"] must be a string`);
  }
  if (l.writable !== undefined) {
    for (const f of c.strArr(l, 'writable')) if (!(f in levelFiles)) c.fail(`"writable": "${f}" must be one of the level's "files"`);
  }
  if (c.num(l, 'par') < 1) c.fail('"par" must be at least 1');
  if (l.startDay !== undefined && !(Number.isInteger(l.startDay) && (l.startDay as number) >= 0 && (l.startDay as number) < (world.days ?? 0))) {
    c.fail(`"startDay" must be a day before the end of the world's ${world.days ?? 0}-day timeline`);
  }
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
    if (g.type === 'discover' || g.type === 'probe' || g.type === 'resolve' || g.type === 'index') {
      c.strArr(g, 'hosts', `${where}goal.`).forEach((h) => host(h, `${where}goal`));
    }
    if (g.type === 'whois') {
      c.strArr(g, 'domains', `${where}goal.`).forEach((d) => {
        if (!world.whois?.[d] && !world.otherRoots?.some((r) => r.domain === d && r.lapsed)) c.fail(`${where}goal: the world has no whois record for "${d}", and it hasn't lapsed`);
      });
    }
    if (g.type === 'secret') {
      const detector = c.str(g, 'detector', `${where}goal.`);
      const repoHost = c.str(g, 'host', `${where}goal.`);
      if (!world.repos?.some((r) => r.host === repoHost && r.secrets.some((s) => s.detector === detector))) {
        c.fail(`${where}goal: no repository on "${repoHost}" has a "${detector}" secret`);
      }
    }
    if (g.type === 'audit') {
      const slug = c.str(g, 'repo', `${where}goal.`);
      const repo = world.repos?.find((r) => r.url.replace(/\.git$/, '').endsWith(`/${slug}`));
      if (!repo) c.fail(`${where}goal: no repository "${slug}" in the world`);
      if (g.audit !== undefined && !repo?.workflows?.some((wf) => wf.findings.some((f) => f.audit === g.audit))) c.fail(`${where}goal: "${slug}" has no "${g.audit}" finding`);
    }
    if (g.type === 'package') c.strArr(g, 'names', `${where}goal.`);
    if (g.type === 'cluster') {
      const cl = world.clusters?.find((x) => x.host === c.str(g, 'host', `${where}goal.`));
      if (!cl) c.fail(`${where}goal: "${g.host}" isn't a cluster's API server`);
      const r = g.resource;
      if (r !== undefined) {
        const one = /^secret\/([^/]+)\/([^/]+)$/.exec(r);
        if (!['version', 'namespaces', 'pods', 'secrets'].includes(r) && !one) c.fail(`${where}goal.resource must be version, namespaces, pods, secrets or secret/<namespace>/<name>`);
        if (one && !cl?.secrets.some((s) => s.namespace === one[1] && s.name === one[2])) c.fail(`${where}goal: the cluster has no secret "${one[2]}" in namespace "${one[1]}"`);
        if (r !== 'version' && cl?.anonymous !== 'admin') c.fail(`${where}goal: "${g.host}" forbids anonymous reads, so only "version" can be read`);
      }
    }
    if (g.type === 'jwt') {
      const h = c.str(g, 'host', `${where}goal.`);
      const mine = (world.tokens ?? []).filter((t) => t.host === h);
      if (!mine.length) c.fail(`${where}goal: "${h}" hands out no token in the world's "tokens"`);
      if (g.sub !== undefined) {
        const subs = mine.map((t) => { const d = decodeJwt(t.token); return 'error' in d ? undefined : d.claims.sub; });
        if (!subs.includes(c.str(g, 'sub', `${where}goal.`))) c.fail(`${where}goal: no token from "${h}" has sub "${g.sub}"`);
      }
    }
    if (g.type === 'image') {
      const ref = c.str(g, 'ref', `${where}goal.`);
      const m = /^([^/]+)\/(.+):([^:/]+)$/.exec(ref);
      const reg = m && world.registries?.find((r) => r.host === m[1]);
      if (!m || !reg?.anonymous || !reg.images.some((i) => i.repo === m[2] && i.tag === m[3])) c.fail(`${where}goal.ref "${ref}" must be registry/repo:tag for an image in an anonymous registry`);
    }
    if (g.type === 'tls') {
      host(c.str(g, 'host', `${where}goal.`), `${where}goal`);
      if (g.issue !== undefined && !['expired', 'self-signed', 'mismatched', 'deprecated'].includes(g.issue)) c.fail(`${where}goal.issue must be expired, self-signed, mismatched or deprecated`);
    }
    if (g.type === 'scan' || g.type === 'vuln' || g.type === 'fetch') host(c.str(g, 'host', `${where}goal.`), `${where}goal`);
    if (g.type === 'vuln') {
      const id = c.str(g, 'id', `${where}goal.`);
      const known = world.hosts.find((h) => h.name === g.host)?.findings?.some((f) => f.id === id);
      if (!known && !id.includes(':')) c.fail(`${where}goal: host "${g.host}" has no finding "${id}"`);
    }
    if (g.type === 'fetch' && !c.str(g, 'path', `${where}goal.`).startsWith('/')) c.fail(`${where}goal.path must start with "/"`);
    if (g.type === 'discover' && g.via !== undefined && !VIAS.includes(g.via)) c.fail(`${where}goal.via must be one of ${VIAS.join(', ')}`);
    if (g.type === 'file') {
      c.str(g, 'name', `${where}goal.`);
      c.strArr(g, 'contains', `${where}goal.`);
      if (g.excludes !== undefined) c.strArr(g, 'excludes', `${where}goal.`);
      if (g.excludeLines !== undefined) c.strArr(g, 'excludeLines', `${where}goal.`);
      if (g.mentions !== undefined) c.strArr(g, 'mentions', `${where}goal.`);
      if (g.ordered !== undefined && (typeof g.ordered !== 'boolean' || (g.contains as string[]).length < 2)) c.fail(`${where}goal.ordered must be true or false, and needs at least two "contains" lines to order`);
    }
    if (g.type === 'record') {
      if (!['A', 'AAAA', 'CNAME', 'MX', 'TXT', 'NS', 'SOA', 'AXFR'].includes(c.str(g, 'rtype', `${where}goal.`))) c.fail(`${where}goal.rtype must be an upper-case DNS record type such as TXT or NS`);
      c.strArr(g, 'names', `${where}goal.`);
    }
    if (g.type === 'alert') {
      c.strArr(g, 'contains', `${where}goal.`);
      if (g.excludes !== undefined) c.strArr(g, 'excludes', `${where}goal.`);
    }
    if ((g.type === 'day' || g.type === 'cron') && !world.days) c.fail(`${where}goal "${g.type}" needs a world with "days" (a timeline)`);
    if (g.type === 'day' && !(Number.isInteger(g.day) && g.day > (l.startDay as number ?? 0) && g.day <= (world.days ?? 0))) c.fail(`${where}goal.day must be after the level's start day and within the world's ${world.days} days`);
    if (g.type === 'calls' && !Array.isArray(l.calls)) c.fail(`${where}goal "calls" needs a "calls" list`);
  });

  const calls = l.calls === undefined ? [] : c.arr(l, 'calls');
  calls.forEach((raw, i) => {
    const where = `calls[${i}].`;
    const k = c.obj(raw, `calls[${i}]`);
    host(c.str(k, 'host', where), `calls[${i}]`);
    if (k.verdict !== 'finding' && k.verdict !== 'fine') c.fail(`${where}verdict must be "finding" or "fine"`);
    if (!['discover', 'probe', 'resolve', 'scan', 'vuln', 'fetch', 'secret', 'tls', 'index', 'whois', 'cluster', 'image', 'jwt'].includes(k.after as string)) c.fail(`${where}after is invalid`);
    if (k.after === 'jwt' && !world.tokens?.some((t) => t.host === k.host)) c.fail(`${where}after "jwt": "${k.host}" hands out no token in the world's "tokens"`);
    if (k.after === 'cluster' && !world.clusters?.some((cl) => cl.host === k.host)) c.fail(`${where}after "cluster": "${k.host}" isn't a cluster's API server`);
    if (k.after === 'image' && !world.registries?.some((r) => r.host === k.host)) c.fail(`${where}after "image": "${k.host}" isn't a registry`);
    const lookups = [...Object.keys(world.whois ?? {}), ...(world.otherRoots ?? []).filter((r) => r.lapsed).map((r) => r.domain)];
    if (k.after === 'whois' && !lookups.some((d) => k.host === d || (k.host as string).endsWith(`.${d}`))) {
      c.fail(`${where}after "whois": the world has no whois record for the domain "${k.host}" sits under`);
    }
    c.str(k, 'why', where);
    c.num(k, 'xp', where);
  });

  if (l.race !== undefined) {
    const steps = c.arr(c.obj(l.race, '"race"'), 'steps', 'race.');
    let last = 0;
    const byDay = steps.some((raw) => (raw as Obj).day !== undefined);
    steps.forEach((raw, i) => {
      const s = c.obj(raw, `race.steps[${i}]`);
      // Steps land after a number of commands (at) or on a day of the timeline (day): one or the other for the whole race.
      const at = c.num(s, byDay ? 'day' : 'at', `race.steps[${i}].`);
      if (byDay && s.at !== undefined) c.fail(`race.steps[${i}]: use "at" or "day" for every step, not both`);
      if (byDay && !world.days) c.fail(`race.steps[${i}].day needs a world with "days"`);
      if (at <= last) c.fail(`race.steps[${i}] must land after the step before`);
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
    .map((f) => validateWorld(readJson(path.join(dir, f), `game/worlds/${f}`), `game/worlds/${f}`, f.replace(/\.json$/, '')))
    .sort((a, b) => a.order - b.order);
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
