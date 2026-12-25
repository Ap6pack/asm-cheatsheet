/**
 * Generate static assets at build time:
 * - search-data.json for client-side search
 * - sitemap.xml for SEO
 * - public/scripts/: the downloadable scripts from content/scripts/
 * Run with: pnpm generate (also runs automatically before dev and build)
 */
import { copyFileSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'fs';
import { resolve } from 'path';
import {
  getSearchEntries,
  getAllModules,
  getAllWorkflows,
  getAllScenarios,
  getAllCaseStudies,
  getAllTools,
  getAllGuides,
  getAllLabs,
  getGameLevels,
  getAllReferencePages,
} from '../src/lib/content/loader';

const baseUrl =
  process.env.NEXT_PUBLIC_SITE_URL ?? 'https://asm-cheatsheet.vercel.app';

function sitemapEntry(url: string, priority: number): string {
  return `  <url>
    <loc>${url}</loc>
    <changefreq>weekly</changefreq>
    <priority>${priority}</priority>
  </url>`;
}

async function main() {
  // Generate search data
  const entries = await getSearchEntries();
  const searchPath = resolve(__dirname, '../public/search-data.json');
  writeFileSync(searchPath, JSON.stringify(entries));
  console.log(`Generated search-data.json with ${entries.length} entries`);

  // Generate sitemap
  const urls: string[] = [];
  const staticPages = ['', '/learn', '/commands', '/tools', '/labs', '/play', '/reference', '/workflows', '/scenarios', '/case-studies', '/guides', '/teams'];
  for (const page of staticPages) {
    urls.push(sitemapEntry(`${baseUrl}${page}`, page === '' ? 1 : 0.8));
  }

  const modules = await getAllModules();
  for (const m of modules) urls.push(sitemapEntry(`${baseUrl}/learn/module-${m.id}`, 0.6));

  const workflows = await getAllWorkflows();
  for (const wf of workflows) urls.push(sitemapEntry(`${baseUrl}/workflows/${wf.slug}`, 0.6));

  const scenarios = await getAllScenarios();
  for (const sc of scenarios) urls.push(sitemapEntry(`${baseUrl}/scenarios/${sc.slug}`, 0.6));

  const caseStudies = await getAllCaseStudies();
  for (const cs of caseStudies) urls.push(sitemapEntry(`${baseUrl}/case-studies/${cs.slug}`, 0.5));

  const tools = await getAllTools();
  for (const t of tools) urls.push(sitemapEntry(`${baseUrl}/tools/${t.slug}`, 0.6));

  const guides = await getAllGuides();
  for (const g of guides) urls.push(sitemapEntry(`${baseUrl}/guides/${g.slug}`, 0.6));

  const labs = await getAllLabs();
  for (const l of labs) urls.push(sitemapEntry(`${baseUrl}/labs/${l.slug}`, 0.7));

  const gameLevels = await getGameLevels();
  for (const l of gameLevels) urls.push(sitemapEntry(`${baseUrl}/play/${l.slug}`, 0.6));

  const referencePages = await getAllReferencePages();
  for (const r of referencePages)
    urls.push(sitemapEntry(`${baseUrl}/reference/${r.slug}`, 0.6));

  const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.join('\n')}
</urlset>`;

  const sitemapPath = resolve(__dirname, '../public/sitemap.xml');
  writeFileSync(sitemapPath, sitemap);
  console.log(`Generated sitemap.xml with ${urls.length} URLs`);

  // Publish the scripts so pages can link to them as downloads. Visitors only
  // see the site, never the repository.
  const scriptsSrc = resolve(__dirname, '../../content/scripts');
  const scriptsOut = resolve(__dirname, '../public/scripts');
  rmSync(scriptsOut, { recursive: true, force: true });
  mkdirSync(scriptsOut, { recursive: true });
  const scripts = readdirSync(scriptsSrc).filter((f) => /\.(sh|py)$/.test(f));
  for (const f of scripts) copyFileSync(resolve(scriptsSrc, f), resolve(scriptsOut, f));
  console.log(`Copied ${scripts.length} scripts to public/scripts/`);
}

main().catch((err) => {
  console.error('Failed to generate static assets:', err);
  process.exit(1);
});
