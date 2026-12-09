import * as path from 'path';
import { unified } from 'unified';
import remarkParse from 'remark-parse';
import remarkRehype from 'remark-rehype';
import rehypeStringify from 'rehype-stringify';
import type { Root, Nodes } from 'mdast';
import type { StepBlock } from './types';
import { highlightCode } from './highlight';

const REPO_BLOB_BASE = 'https://github.com/Ap6pack/asm-cheatsheet/blob/main';

export interface MarkdownToHtmlOptions {
  /**
   * Path of the markdown's source file, relative to content/. When given,
   * relative links (`../tools/modern_tools.md`) are resolved against it and
   * pointed at the file on GitHub, since they would 404 on the site.
   */
  sourcePath?: string;
}

/** Point a relative link written for GitHub at the file on GitHub. */
export function resolveContentLink(url: string, sourcePath: string): string {
  // Absolute URLs, protocol-relative URLs, site paths, in-page anchors and
  // mailto:/other schemes are left alone.
  if (/^(?:[a-z][a-z\d+.-]*:|\/|#)/i.test(url)) return url;
  const hashAt = url.indexOf('#');
  const target = hashAt === -1 ? url : url.slice(0, hashAt);
  const hash = hashAt === -1 ? '' : url.slice(hashAt);
  const resolved = path.posix.normalize(
    path.posix.join(path.posix.dirname(sourcePath), target)
  );
  // A link that climbs out of content/ (e.g. ../../CONTRIBUTING.md) points at
  // the repository root.
  const repoPath = resolved.startsWith('../')
    ? resolved.replace(/^(\.\.\/)+/, '')
    : `content/${resolved}`;
  const href = `${REPO_BLOB_BASE}/${repoPath}`;
  return href + hash;
}

function rewriteLinks(sourcePath: string) {
  const walk = (node: Nodes) => {
    if (node.type === 'link' || node.type === 'definition') {
      node.url = resolveContentLink(node.url, sourcePath);
    }
    if ('children' in node) node.children.forEach(walk);
  };
  return () => (tree: Root) => walk(tree);
}

/**
 * The site's markdown pipeline. remark-rehype runs without
 * allowDangerousHtml, so raw HTML in the source is dropped rather than
 * passed through.
 */
export async function markdownToHtml(
  markdown: string,
  options: MarkdownToHtmlOptions = {}
): Promise<string> {
  const processor = unified().use(remarkParse);
  if (options.sourcePath) processor.use(rewriteLinks(options.sourcePath));
  const result = await processor
    .use(remarkRehype)
    .use(rehypeStringify)
    .process(markdown);
  return String(result);
}

/**
 * A step block ready for the client: prose rendered to HTML, code
 * syntax-highlighted (`code` keeps the raw text for copying).
 */
export type RenderedStepBlock =
  | { type: 'prose'; html: string }
  | { type: 'code'; language: string; code: string; html: string };

/** Render the prose and highlight the code of a workflow step or scenario phase. */
export async function renderStepBlocks(
  blocks: StepBlock[],
  sourcePath: string
): Promise<RenderedStepBlock[]> {
  return Promise.all(
    blocks.map(async (block) =>
      block.type === 'prose'
        ? {
            type: 'prose' as const,
            html: await markdownToHtml(block.markdown, { sourcePath }),
          }
        : { ...block, html: await highlightCode(block.code, block.language) }
    )
  );
}

/**
 * Render a single line of markdown (bold, code, links) for use inside an
 * existing element: the wrapping paragraph is removed.
 */
export async function inlineMarkdownToHtml(
  markdown: string,
  options: MarkdownToHtmlOptions = {}
): Promise<string> {
  const html = (await markdownToHtml(markdown, options)).trim();
  return html.replace(/^<p>([\s\S]*)<\/p>$/, '$1');
}
