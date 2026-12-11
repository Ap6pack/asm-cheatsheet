import * as fs from 'fs';
import * as path from 'path';
import { unified } from 'unified';
import remarkParse from 'remark-parse';
import remarkGfm from 'remark-gfm';
import remarkRehype from 'remark-rehype';
import rehypeStringify from 'rehype-stringify';
import rehypeSlug from 'rehype-slug';
import type { Root, Nodes } from 'mdast';
import type { StepBlock } from './types';
import { highlightCode } from './highlight';
import { getContentDir } from './extractors';

const REPO_BLOB_BASE = 'https://github.com/Ap6pack/asm-cheatsheet/blob/main';

export interface MarkdownToHtmlOptions {
  /**
   * Path of the markdown's source file, relative to content/. When given,
   * relative links (`../tools/modern_tools.md`) are resolved against it and
   * pointed at the file on GitHub, since they would 404 on the site.
   */
  sourcePath?: string;
}

/**
 * Content files (paths relative to content/) that the site renders, and the
 * page each one becomes. Files published through reference-pages.json and
 * guides/*.md are added on top of these in siteRouteFor().
 */
const SITE_ROUTES: Record<string, string> = {
  'examples/case_studies.md': '/case-studies',
  'examples/practical_workflows.md': '/workflows',
  'quick-reference/scenario-cards.md': '/scenarios',
  'resources/command_cheatsheet.md': '/commands',
  'resources/learning_guide.md': '/learn',
  'tools/recon_tools.md': '/tools',
  'tools/cloud_enum_tools.md': '/tools',
  'tools/modern_tools.md': '/tools',
  'tools/README.md': '/tools',
};

/** Files that live at the repository root rather than in content/. */
const REPO_ROOT_FILES = new Set([
  'README.md',
  'CONTRIBUTING.md',
  'CONTRIBUTORS.md',
  'CHANGELOG.md',
  'SECURITY.md',
  'LICENSE',
  'IMPLEMENTATION_STRATEGY.md',
]);

let referenceRoutes: Record<string, string> | undefined;

function getReferenceRoutes(): Record<string, string> {
  if (!referenceRoutes) {
    referenceRoutes = {};
    try {
      const manifest = JSON.parse(
        fs.readFileSync(path.join(getContentDir(), 'reference-pages.json'), 'utf-8')
      ) as { pages: { slug: string; file: string }[] };
      for (const page of manifest.pages) {
        referenceRoutes[page.file] = `/reference/${page.slug}`;
      }
    } catch {
      // Without the manifest, links fall back to GitHub.
    }
  }
  return referenceRoutes;
}

/**
 * The site page a content file is published as, if it is published.
 * `wholeFile` is true when the page renders the whole file, so its headings
 * (and GitHub-style anchors into them) exist on the page.
 */
function siteRouteFor(
  contentPath: string
): { route: string; wholeFile: boolean } | undefined {
  // A directory link (`../scripts/`) means the directory's README.
  const file = contentPath.endsWith('/') || !path.posix.extname(contentPath)
    ? path.posix.join(contentPath, 'README.md')
    : contentPath;
  const guide = /^guides\/([^/]+)\.md$/.exec(file);
  if (guide) return { route: `/guides/${guide[1]}`, wholeFile: true };
  const reference = getReferenceRoutes()[file];
  if (reference) return { route: reference, wholeFile: true };
  const route = SITE_ROUTES[file];
  return route ? { route, wholeFile: false } : undefined;
}

/**
 * Resolve a relative link written for GitHub (`../tools/modern_tools.md`)
 * against its source file. If the target is published on the site, link to
 * that page; otherwise link to the file on GitHub, since a raw .md path
 * would 404 on the site.
 */
export function resolveContentLink(url: string, sourcePath: string): string {
  // Absolute URLs, protocol-relative URLs, site paths, in-page anchors and
  // mailto:/other schemes are left alone.
  if (/^(?:[a-z][a-z\d+.-]*:|\/|#)/i.test(url)) return url;
  const hashAt = url.indexOf('#');
  const target = hashAt === -1 ? url : url.slice(0, hashAt);
  const hash = hashAt === -1 ? '' : url.slice(hashAt);
  const isDir = target.endsWith('/');
  let resolved = path.posix.normalize(
    path.posix.join(path.posix.dirname(sourcePath), target)
  );
  if (isDir && !resolved.endsWith('/')) resolved += '/';

  if (!resolved.startsWith('../')) {
    const site = siteRouteFor(resolved);
    // Pages that render a whole file keep GitHub-style heading ids, so an
    // anchor still lands on its section. Pages built from parts of a file
    // (workflows, case studies) don't have them: drop the anchor.
    if (site) return site.wholeFile ? site.route + hash : site.route;
  }

  // A link that climbs out of content/ (e.g. ../../CONTRIBUTING.md) points at
  // the repository root, as do links to root files written from before the
  // content moved under content/ (`../README.md` from quick-reference/).
  const stripped = resolved.replace(/^(\.\.\/)+/, '');
  const repoPath =
    resolved.startsWith('../') || REPO_ROOT_FILES.has(stripped)
      ? stripped
      : `content/${resolved}`;
  return `${REPO_BLOB_BASE}/${repoPath}${hash}`;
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
  // GitHub-flavoured markdown: tables, strikethrough, task lists and bare
  // URLs as links, matching how the same files render on GitHub.
  const processor = unified().use(remarkParse).use(remarkGfm);
  if (options.sourcePath) processor.use(rewriteLinks(options.sourcePath));
  const result = await processor
    .use(remarkRehype)
    // GitHub-style heading ids, so in-page links written for GitHub
    // (`[Find Subdomains](#-find-subdomains)`) work on the site too.
    .use(rehypeSlug)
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
