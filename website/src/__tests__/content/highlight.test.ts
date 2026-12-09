// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { highlightCode } from '../../lib/content/highlight';

describe('highlightCode', () => {
  it('emits both themes, with readable comment colours', async () => {
    const html = (await highlightCode('# a comment\necho hi | cat')).toLowerCase();
    // Dark colours ride along as --shiki-dark for globals.css to apply
    expect(html).toContain('--shiki-dark:');
    // The GitHub themes' comment grey is too faint on the site's code background
    expect(html).not.toContain('#6a737d');
    expect(html).toContain('color:#57606a');
    expect(html).toContain('--shiki-dark:#8b949e');
    expect(html).not.toContain('#d73a49');
  });

  it('renders an unknown language as plain text instead of throwing', async () => {
    const html = await highlightCode('a <b> c', 'not-a-language');
    expect(html).toContain('a &#x3C;b> c');
  });
});
