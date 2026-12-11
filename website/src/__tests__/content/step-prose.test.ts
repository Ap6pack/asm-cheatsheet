// @vitest-environment node
import { describe, it, expect } from 'vitest';
import {
  parseWorkflows,
  parseScenarios,
  extractWorkflows,
  extractScenarios,
} from '../../lib/content/extractors';
import {
  markdownToHtml,
  inlineMarkdownToHtml,
  renderStepBlocks,
  resolveContentLink,
} from '../../lib/content/markdown';

const FENCE = '```';

describe('parseWorkflows: step prose', () => {
  const source = [
    '## 🟡 Sample Workflow',
    '',
    '**Scenario:** Testing the parser',
    '',
    '**Time Required:** 20 minutes  ',
    '**Prerequisites:** the [toolchain](../tools/modern_tools.md)  ',
    '**Output:** A report',
    '',
    '> An intro note that belongs to no step.',
    '',
    '### Step 1: Set Up (5 minutes)',
    '',
    'Before you start, read this.',
    '',
    `${FENCE}bash`,
    'echo one',
    FENCE,
    '',
    '> **Warning:** between the blocks.',
    '',
    `${FENCE}bash`,
    'echo two',
    FENCE,
    '',
    'After the blocks, with a [link](../tools/modern_tools.md#alterx).',
    '',
    '---',
    '',
    '### Step 2: Write a Report',
    '',
    'The script writes markdown through a heredoc:',
    '',
    // An outer four-backtick fence holding a heredoc of markdown that has its
    // own ``` fences and headings, including one that looks like a step.
    `${FENCE}\`bash`,
    "cat > report.md << 'EOF'",
    '## Findings',
    '### Step 9: Not a real step',
    `${FENCE}bash`,
    'nuclei -l targets.txt',
    FENCE,
    'EOF',
    `${FENCE}\``,
    '',
    'Then review it.',
    '',
    '### Step 3: Generate (10 minutes)',
    '',
    // A plain fence whose heredoc holds ## and ### lines (the common case in
    // practical_workflows.md) and an info-string fence, which can't close it.
    `${FENCE}bash`,
    'cat > summary.md << EOF',
    '# Summary',
    '## Critical Findings',
    '### Exposed Databases',
    `${FENCE}json`,
    'EOF',
    FENCE,
    '',
    '<!-- a comment that should not become prose -->',
    '',
    '---',
    '',
    '## 🟢 Next Workflow',
    '',
    '### Step 1: Only Step',
    '',
    `${FENCE}bash`,
    'true',
    FENCE,
  ].join('\n');

  const workflows = parseWorkflows(source);
  const [sample] = workflows;

  it('splits workflows and steps only at real headings', () => {
    expect(workflows.map((w) => w.title)).toEqual([
      'Sample Workflow',
      'Next Workflow',
    ]);
    expect(sample.steps.map((s) => s.title)).toEqual([
      'Set Up',
      'Write a Report',
      'Generate',
    ]);
    expect(sample.steps[0].timeEstimate).toBe('5 minutes');
    expect(sample.scenario).toBe('Testing the parser');
    expect(sample.timeEstimate.display).toBe('20 minutes');
  });

  it('keeps intro prose before Step 1, without the metadata lines', () => {
    expect(sample.intro).toEqual([
      { type: 'prose', markdown: '> An intro note that belongs to no step.' },
    ]);
    expect(sample.prerequisites).toBe(
      'the [toolchain](../tools/modern_tools.md)'
    );
    expect(sample.output).toBe('A report');
    // A workflow with nothing between its metadata and Step 1
    expect(workflows[1].intro).toEqual([]);
  });

  it('keeps prose and code in source order', () => {
    expect(sample.steps[0].blocks).toEqual([
      { type: 'prose', markdown: 'Before you start, read this.' },
      { type: 'code', language: 'bash', code: 'echo one' },
      { type: 'prose', markdown: '> **Warning:** between the blocks.' },
      { type: 'code', language: 'bash', code: 'echo two' },
      {
        type: 'prose',
        markdown:
          'After the blocks, with a [link](../tools/modern_tools.md#alterx).',
      },
    ]);
  });

  it('never puts code in the prose, so no code block is duplicated', () => {
    for (const wf of workflows) {
      for (const step of wf.steps) {
        const codes = step.blocks.filter((b) => b.type === 'code');
        expect(step.codeBlocks).toEqual(
          codes.map((b) => ({ language: b.language, code: b.code }))
        );
        for (const block of step.blocks) {
          if (block.type === 'prose') expect(block.markdown).not.toContain(FENCE);
        }
      }
    }
  });

  it('keeps a heredoc with nested fences whole, as one code block', () => {
    const step = sample.steps[1];
    expect(step.blocks.map((b) => b.type)).toEqual(['prose', 'code', 'prose']);
    expect(step.codeBlocks).toHaveLength(1);
    expect(step.codeBlocks[0].code).toBe(
      [
        "cat > report.md << 'EOF'",
        '## Findings',
        '### Step 9: Not a real step',
        `${FENCE}bash`,
        'nuclei -l targets.txt',
        FENCE,
        'EOF',
      ].join('\n')
    );
    expect(step.blocks[2]).toEqual({ type: 'prose', markdown: 'Then review it.' });
  });

  it('keeps headings inside a fenced heredoc as code', () => {
    const step = sample.steps[2];
    expect(step.codeBlocks).toHaveLength(1);
    expect(step.codeBlocks[0].code).toContain('### Exposed Databases');
    expect(step.codeBlocks[0].code).toContain(`${FENCE}json`);
  });

  it('drops trailing --- separators and HTML comments', () => {
    expect(sample.steps[2].blocks.map((b) => b.type)).toEqual(['code']);
    expect(sample.steps[0].content).not.toMatch(/---\s*$/);
  });
});

describe('parseScenarios: phase prose', () => {
  const source = [
    '# Cards',
    '',
    '## 🐛 SCENARIO 1: Bug Bounty - Target Mapping',
    '',
    '### Intelligent Target Discovery',
    '',
    'Run this end to end.',
    '',
    `${FENCE}bash`,
    "cat > plan.md << 'EOF'",
    '## Testing Priority',
    '### Phase 1: High-Value Targets (First 2 hours)',
    '\\`\\`\\`bash',
    'nuclei -t exposures/',
    '\\`\\`\\`',
    'EOF',
    FENCE,
    '',
    '### Phase 2: Report (30 minutes)',
    '',
    `${FENCE}bash`,
    'echo done',
    FENCE,
  ].join('\n');

  const [scenario] = parseScenarios(source);

  it('finds only the phases outside code blocks', () => {
    expect(scenario.title).toBe('Bug Bounty');
    expect(scenario.subtitle).toBe('Target Mapping');
    expect(
      scenario.phases.map((p) => [p.phaseNumber, p.title, p.timeEstimate])
    ).toEqual([
      [1, 'Intelligent Target Discovery', ''],
      [2, 'Report', '30 minutes'],
    ]);
  });

  it('extracts phase prose around the code', () => {
    expect(scenario.phases[0].blocks.map((b) => b.type)).toEqual([
      'prose',
      'code',
    ]);
    expect(scenario.phases[0].codeBlocks[0].code).toContain(
      '### Phase 1: High-Value Targets'
    );
  });
});

describe('workflow and scenario content', () => {
  it('gives every step its code, with headings in heredocs left in place', () => {
    const newDomain = extractWorkflows().find(
      (w) => w.slug === 'new-domain-assessment'
    )!;
    const report = newDomain.steps.find((s) => s.title === 'Analysis and Reporting')!;
    expect(report.codeBlocks).toHaveLength(1);
    expect(report.codeBlocks[0].code).toContain('## Key Findings');
    for (const wf of extractWorkflows()) {
      for (const step of wf.steps) expect(step.blocks.length).toBeGreaterThan(0);
    }
  });

  it('gives the verified workflows their intro notes, and no other workflow one', () => {
    const intros = Object.fromEntries(
      extractWorkflows().map((w) => [w.slug, w.intro])
    );
    const notes: Record<string, string> = {
      'subdomain-takeover-sweep': 'Every command here was run end to end',
      'cloud-migration-assessment': 'Every command was run end to end',
    };
    for (const [slug, intro] of Object.entries(intros)) {
      if (slug in notes) {
        expect(intro).toHaveLength(1);
        expect(intro[0]).toMatchObject({
          type: 'prose',
          markdown: expect.stringContaining(notes[slug]),
        });
      } else {
        expect(intro).toEqual([]);
      }
    }
  });

  it('does not turn a heredoc report into scenario phases', () => {
    const ma = extractScenarios().find((s) => s.slug === 'ma-due-diligence')!;
    expect(ma.phases.map((p) => p.title)).toEqual([
      'Asset Inventory',
      'Technology & Risk Analysis',
      'Comprehensive Security Assessment',
    ]);
  });
});

describe('step prose rendering', () => {
  it('renders one-line markdown without a wrapping paragraph', async () => {
    expect(
      await inlineMarkdownToHtml('see the [toolchain](../tools/modern_tools.md)', {
        sourcePath: 'examples/practical_workflows.md',
      })
    ).toBe('see the <a href="/tools">toolchain</a>');
  });

  it('points relative links at the site page a file is published as', () => {
    const src = 'examples/practical_workflows.md';
    // Pages built from parts of a file have no heading ids: the anchor is dropped.
    expect(resolveContentLink('../tools/modern_tools.md#alterx', src)).toBe('/tools');
    expect(resolveContentLink('change_tracking.md', src)).toBe(
      '/reference/change-tracking'
    );
    expect(resolveContentLink('case_studies.md#case-study-2', src)).toBe(
      '/case-studies'
    );
    expect(resolveContentLink('../guides/integrating_threat_intel.md', src)).toBe(
      '/guides/integrating_threat_intel'
    );
    expect(resolveContentLink('../resources/learning_guide.md', src)).toBe('/learn');
    // Whole-file pages keep the anchor: their headings carry GitHub's ids.
    expect(
      resolveContentLink('../getting-started.md#4-read-the-results', 'scripts/README.md')
    ).toBe('/reference/getting-started#4-read-the-results');
    // A directory link means its README.
    expect(resolveContentLink('scripts/', 'getting-started.md')).toBe(
      '/reference/automation-scripts'
    );
    expect(resolveContentLink('../tools/', 'quick-reference/README.md')).toBe('/tools');
  });

  it('sends links to unpublished files to GitHub', () => {
    const src = 'examples/practical_workflows.md';
    expect(resolveContentLink('../../CONTRIBUTING.md', src)).toBe(
      'https://github.com/Ap6pack/asm-cheatsheet/blob/main/CONTRIBUTING.md'
    );
    // Written before content/ existed: the root README, not content/README.md.
    expect(resolveContentLink('../README.md', 'quick-reference/README.md')).toBe(
      'https://github.com/Ap6pack/asm-cheatsheet/blob/main/README.md'
    );
    expect(resolveContentLink('../CONTRIBUTING.md#testing-standards', 'scripts/README.md')).toBe(
      'https://github.com/Ap6pack/asm-cheatsheet/blob/main/CONTRIBUTING.md#testing-standards'
    );
    expect(resolveContentLink('basic_asm_scan.sh', 'scripts/README.md')).toBe(
      'https://github.com/Ap6pack/asm-cheatsheet/blob/main/content/scripts/basic_asm_scan.sh'
    );
    for (const url of ['https://example.com', '/tools', '#step-2', 'mailto:a@b.c']) {
      expect(resolveContentLink(url, src)).toBe(url);
    }
  });

  it('gives headings GitHub-style ids so in-page links work', async () => {
    const html = await markdownToHtml(
      '[jump](#-find-subdomains)\n\n### 🔍 Find Subdomains'
    );
    expect(html).toContain('href="#-find-subdomains"');
    expect(html).toContain('<h3 id="-find-subdomains">');
  });

  it('renders GitHub-flavoured tables', async () => {
    const html = await markdownToHtml('| Step | Tool |\n|---|---|\n| 1 | subfinder |');
    expect(html).toContain('<table>');
    expect(html).toContain('<td>subfinder</td>');
  });

  it('renders markdown and drops raw HTML', async () => {
    const html = await markdownToHtml(
      '> **Note** with `code`\n\n<script>alert(1)</script>\n\n- a\n- b'
    );
    expect(html).toContain('<blockquote>');
    expect(html).toContain('<strong>Note</strong>');
    expect(html).toContain('<code>code</code>');
    expect(html).toContain('<li>a</li>');
    expect(html).not.toContain('<script');
  });

  it('renders prose blocks and highlights code blocks', async () => {
    const code = { type: 'code' as const, language: 'bash', code: 'echo hi' };
    const rendered = await renderStepBlocks(
      [{ type: 'prose', markdown: 'See [tools](../tools/modern_tools.md).' }, code],
      'examples/practical_workflows.md'
    );
    // Raw code is kept for copying; html is Shiki's highlighted rendering
    expect(rendered[1]).toMatchObject(code);
    expect(rendered[1]).toHaveProperty(
      'html',
      expect.stringMatching(/^<pre class="shiki[\s\S]*echo[\s\S]*<\/pre>$/)
    );
    expect(rendered[0]).toEqual({
      type: 'prose',
      html: '<p>See <a href="/tools">tools</a>.</p>',
    });
  });
});
