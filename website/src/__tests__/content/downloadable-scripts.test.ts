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
  it('the Compliance Audit download matches the script shown on the page', () => {
    const scenario = extractScenarios().find((s) => s.slug === 'compliance-audit');
    const code = scenario?.phases
      .flatMap((phase) => phase.blocks)
      .filter((block) => block.type === 'code');
    expect(code).toHaveLength(1);

    const download = readFileSync(path.join(SCRIPTS, 'compliance_audit.sh'), 'utf8');
    expect(code![0].type === 'code' && code![0].code.trimEnd()).toBe(download.trimEnd());
  });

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
