import { describe, it, expect } from 'vitest';
import { extractGameLevels, extractGameWorlds } from '../../lib/content/game';
import { createShellState, runCommand } from '../../lib/game/shell';
import { applyEvents, levelStatus, newRun, raceState } from '../../lib/game/level';
import { bucketLabel, isUnderRoot, passiveSubdomains } from '../../lib/game/world';
import type { ShellState } from '../../lib/game/shell';

const world = extractGameWorlds().find((w) => w.id === 'larkspur')!;
const levels = extractGameLevels().filter((l) => l.world === 'larkspur');
const R = 'larkspurhealth.example';
const BACKUPS = 'larkspur-backups.s3.amazonaws.com';

function session() {
  let state: ShellState = createShellState(world, null);
  return (cmd: string) => {
    const res = runCommand(world, state, cmd);
    state = res.state;
    return { ...res, out: res.lines.filter((l) => l.kind === 'out').map((l) => l.text), all: res.lines.map((l) => l.text) };
  };
}

describe('World 5: Larkspur Health', () => {
  it('is the fifth world, with six levels numbered 25 to 30', () => {
    expect(world.order).toBe(5);
    expect(levels.map((l) => l.number)).toEqual([25, 26, 27, 28, 29, 30]);
  });

  it("treats the organisation's buckets as in scope and labels them short", () => {
    expect(isUnderRoot(world, BACKUPS)).toBe(true);
    expect(isUnderRoot(world, 'someone-else.s3.amazonaws.com')).toBe(false);
    expect(bucketLabel(BACKUPS)).toBe('s3:larkspur-backups');
    expect(bucketLabel('larkspurdata.blob.core.windows.net')).toBe('azure:larkspurdata');
    expect(bucketLabel(`www.${R}`)).toBeNull();
  });

  it('self-signed certificates never reach passive sources', () => {
    expect(passiveSubdomains(world)).not.toContain(`telemetry.${R}`);
    expect(passiveSubdomains(world)).toContain(`meet.${R}`);
  });

  it('cloud_enum finds buckets by keyword, and shows which are open', () => {
    const sh = session();
    const res = sh('cloud_enum -k larkspur');
    const text = res.out.join('\n');
    expect(text).toContain(`OPEN S3 BUCKET: http://${BACKUPS}/`);
    expect(text).toContain('Protected S3 Bucket: http://larkspur-logs.s3.amazonaws.com/');
    expect(text).toContain('OPEN AZURE CONTAINER: http://larkspurdata.blob.core.windows.net/exports/');
    expect(res.events).toContainEqual(expect.objectContaining({ type: 'discover', via: 'cloud', hosts: expect.arrayContaining([BACKUPS]) }));
    expect(sh('cloud_enum -k larkspur --disable-azure --disable-gcp').out.join('\n')).not.toContain('azure');
  });

  it('active scans of a bucket are refused, but curl -I proves access', () => {
    const sh = session();
    expect(sh(`nmap ${BACKUPS}`).events).toContainEqual(expect.objectContaining({ type: 'scope-block' }));
    const head = sh(`curl -sI https://${BACKUPS}/prod-db-2026-12-08.sql.gz`);
    expect(head.out[0]).toBe('HTTP/1.1 200 OK');
    expect(head.events).toContainEqual({ type: 'fetch', host: BACKUPS, path: '/prod-db-2026-12-08.sql.gz' });
  });

  it('uncover matches certificate organisations and formats its output', () => {
    const sh = session();
    expect(sh(`uncover -q 'ssl:"Larkspur Health"' -silent`).out).toContain('198.51.100.15:5601');
    expect(sh(`uncover -q 'ssl:"Larkspur Health"' -f host:port -silent`).out).toContain(`telemetry.${R}:5601`);
    expect(sh(`uncover -q 'http.title:"Mirth"' -f host -silent`).out).toEqual([`mirth.${R}`]);
  });

  it('ffuf finds unlinked paths, and -ac filters a catch-all server', () => {
    const sh = session();
    expect(sh(`ffuf -u https://portal.${R}/FUZZ -w common.txt -s`).out).toContain('actuator/heapdump');
    expect(sh(`ffuf -u https://api.${R}/FUZZ -w common.txt -s`).out).toHaveLength(30);
    expect(sh(`ffuf -u https://api.${R}/FUZZ -w common.txt -ac -s`).out).toEqual(['graphql', 'health']);
    expect(sh(`ffuf -u https://api.${R}/FUZZ -w common.txt -fs 136 -s`).out).toEqual(['graphql', 'health']);
    expect(sh(`ffuf -u https://sso.${R}/FUZZ -w common.txt`).events).toContainEqual(expect.objectContaining({ type: 'scope-block' }));
  });

  it('cloudlist needs the provider config, and its IPs expose a dangling record', () => {
    const sh = session();
    expect(sh('cloudlist -silent').exitCode).not.toBe(0);
    expect(sh('cloudlist -pc provider-config.yaml -host -silent').out).toContain(`reports-staging.${R}`);
    sh('cloudlist -pc provider-config.yaml -ip -silent > cloud-ips.txt');
    const diff = sh(`subfinder -d ${R} -silent | dnsx -a -resp-only -silent | anew cloud-ips.txt`).out;
    expect(diff).toContain('198.51.100.23');
    expect(diff).not.toContain('198.51.100.10');
  });

  it('Cloud Burst is lost if you dawdle', () => {
    const level = levels.find((l) => l.slug === 'cloud-burst')!;
    let state: ShellState = createShellState(world, level.tools, level.files);
    let run = newRun(level);
    for (const cmd of ['ls', 'pwd', 'whoami', 'help', 'date']) {
      const res = runCommand(world, state, cmd);
      state = res.state;
      run = applyEvents(world, level, run, res.events, state).run;
    }
    expect(raceState(level, run)?.breached).toBe(BACKUPS);
    expect(levelStatus(level, run).lost).toBe(true);
  });
});
