import { codeToHtml, bundledLanguages } from 'shiki';

/**
 * Syntax-highlight code for both themes. Shiki emits the light colour inline
 * and the dark one as --shiki-dark, which globals.css applies under .dark.
 *
 * The GitHub themes' comment grey (and the light theme's keyword red) fall
 * below WCAG AA's 4.5:1 on the site's code background (--muted), so they are
 * swapped for shades of the same hues that pass.
 */
export function highlightCode(code: string, language = 'bash'): Promise<string> {
  // An unknown fence language (a typo, or one Shiki lacks) would throw and
  // fail the build; render it as plain text instead.
  const lang = language in bundledLanguages ? language : 'text';
  return codeToHtml(code, {
    lang,
    themes: { light: 'github-light', dark: 'github-dark' },
    colorReplacements: {
      'github-light': {
        '#6a737d': '#57606a', // comments: 4.4 -> 5.8 on #f1f5f9
        '#d73a49': '#cf222e', // keywords and operators: 4.2 -> 4.9
      },
      'github-dark': {
        '#6a737d': '#8b949e', // comments: 3.0 -> 4.8 on #1e293b
      },
    },
  });
}
