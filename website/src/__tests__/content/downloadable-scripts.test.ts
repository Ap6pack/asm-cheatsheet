// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync, readdirSync } from 'fs';
import path from 'path';
import { extractScenarios } from '../../lib/content/extractors';

// Scripts in content/scripts/ are published at /scripts/<name> by
// scripts/generate-search-data.ts, so pages can offer them as downloads.
const CONTENT = path.resolve(__dirname, '../../../../content');
const SCRIPTS = path.join(CONTENT, 'scripts');

function markdownFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return markdownFiles(full);
    return entry.name.endsWith('.md') ? [full] : [];
  });
}

describe('downloadable scripts', () => {
  // Each scenario's phases are one script, split into steps on the page.
  const SCENARIO_SCRIPTS: Record<string, string> = {
    'incident-response': 'incident_response.sh',
    'ma-due-diligence': 'ma_due_diligence.sh',
    'bug-bounty': 'bug_bounty_recon.sh',
    'compliance-audit': 'compliance_audit.sh',
  };

  it('offers a download for every scenario', () => {
    expect(extractScenarios().map((s) => s.slug).sort()).toEqual(
      Object.keys(SCENARIO_SCRIPTS).sort()
    );
  });

  it.each(Object.entries(SCENARIO_SCRIPTS))(
    'the %s download is its phases’ code, in order',
    (slug, script) => {
      const scenario = extractScenarios().find((s) => s.slug === slug)!;
      const code = scenario.phases
        .flatMap((phase) => phase.blocks)
        .flatMap((block) => (block.type === 'code' ? [block.code.trimEnd()] : []));
      expect(code.length).toBeGreaterThan(0);

      const download = readFileSync(path.join(SCRIPTS, script), 'utf8');
      expect(code.join('\n\n')).toBe(download.trimEnd());
    }
  );

  it('every /scripts/ link in the content names a script that exists', () => {
    const links = markdownFiles(CONTENT).flatMap((file) =>
      [...readFileSync(file, 'utf8').matchAll(/\]\(\/scripts\/([^)#\s]+)\)/g)].map(
        (m) => ({ file: path.relative(CONTENT, file), script: m[1] })
      )
    );
    expect(links.length).toBeGreaterThan(0);
    for (const link of links) {
      expect(existsSync(path.join(SCRIPTS, link.script)), `${link.file} → ${link.script}`).toBe(true);
    }
  });
});
