/**
 * Polite crawler for LAU's public Academic Catalog (catalog.lau.edu.lb): undergraduate program
 * pages, the Liberal Arts (general education) pages, and one course-description page per subject.
 *
 *   npx tsx scripts/catalogue/crawl-lau.ts --year auto    (or e.g. --year 2026-2027)
 *
 * Same rules as the AUB crawler: robots.txt, an identifying User-Agent, one request at a time
 * with a pause. LAU's site sits behind Cloudflare, which refuses some networks outright (cloud
 * servers among them); the crawler then stops and says so rather than trying to get around it.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import * as cheerio from 'cheerio';
import { mainContent } from '../../src/catalogue/lau.js';
import { UA, arg, loadRobots, newestYear, sleep } from './common.js';

const ORIGIN = 'https://catalog.lau.edu.lb';
const DELAY_MS = Number(arg('delay', '2500'));
const MAX_PAGES = Number(arg('max', '600'));

async function main() {
  // robots.txt is served even to blocked networks, so probe a real page.
  const probe = await fetch(`${ORIGIN}/`, { headers: { 'user-agent': UA } });
  if (probe.status === 403) {
    console.error('LAU\'s firewall (Cloudflare) refused this network (HTTP 403). Run the crawl from another network, or ask LAU to allow it.');
    process.exit(2);
  }
  const requested = arg('year', 'auto');
  const YEAR = requested === 'auto' ? await newestYear('long', (y) => `${ORIGIN}/${y}/undergraduate/programs/`) : requested;
  if (!/^\d{4}-\d{4}$/.test(YEAR)) throw new Error('--year must be "auto" or look like 2026-2027');
  const OUT = join('.cache', 'lau-catalogue', YEAR);
  mkdirSync(join(OUT, 'pages'), { recursive: true });
  writeFileSync(join('.cache', 'lau-catalogue', 'latest-year'), YEAR);
  console.log(`LAU catalogue ${YEAR}`);
  const allowed = await loadRobots(ORIGIN);

  const kindOf = (path: string): 'program' | 'courses' | 'general' | 'index' | null => {
    if (new RegExp(`^/${YEAR}/undergraduate/programs/[a-z0-9-]+\\.php$`, 'i').test(path)) return 'program';
    if (new RegExp(`^/${YEAR}/courses/[a-z]{2,4}\\.php$`, 'i').test(path)) return 'courses';
    if (new RegExp(`^/${YEAR}/undergraduate/[a-z0-9/-]*(?:liberal|lac|general-education|core-curriculum)[a-z0-9-]*\\.php$`, 'i').test(path)) return 'general';
    if ([`/${YEAR}/undergraduate/programs/`, `/${YEAR}/courses/`, `/${YEAR}/undergraduate/`].includes(path)) return 'index';
    return null;
  };

  const queue: URL[] = [`/${YEAR}/undergraduate/programs/`, `/${YEAR}/courses/`, `/${YEAR}/undergraduate/`].map((p) => new URL(p, ORIGIN));
  const seen = new Set(queue.map((u) => u.pathname.toLowerCase()));
  const manifest: Record<string, { url: string; kind: string; title: string; bytes: number }> = {};
  let fetched = 0;
  const failures: string[] = [];
  while (queue.length && fetched < MAX_PAGES) {
    const url = queue.shift()!;
    if (fetched > 0) await sleep(DELAY_MS);
    fetched++;
    let html: string;
    try {
      const res = await fetch(url, { headers: { 'user-agent': UA, accept: 'text/html' }, signal: AbortSignal.timeout(30_000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      html = await res.text();
    } catch (e) {
      failures.push(`${url.pathname}: ${(e as Error).message}`);
      continue;
    }
    const kind = kindOf(url.pathname)!;
    const $ = cheerio.load(html);
    $('a[href]').each((_, a) => {
      try {
        const u = new URL($(a).attr('href')!, url);
        u.hash = '';
        if (u.origin !== ORIGIN || u.search || seen.has(u.pathname.toLowerCase()) || !kindOf(u.pathname) || !allowed(u.pathname)) return;
        seen.add(u.pathname.toLowerCase());
        queue.push(u);
      } catch {
        /* not a URL */
      }
    });
    if (kind === 'index') continue;
    const { title, html: content } = mainContent(html);
    const slug = (kind === 'courses' ? 'courses-' : '') + url.pathname.split('/').pop()!.replace(/\.php$/i, '').toLowerCase();
    writeFileSync(join(OUT, 'pages', `${slug}.json`), JSON.stringify({ url: url.href, slug, kind, title, fetchedAt: new Date().toISOString(), html: content }));
    manifest[slug] = { url: url.href, kind, title, bytes: content.length };
    console.log(`${String(fetched).padStart(3)} ${kind.padEnd(8)} ${slug} (${content.length} B) ${title}`);
  }
  writeFileSync(join(OUT, 'manifest.json'), JSON.stringify({ year: YEAR, crawledAt: new Date().toISOString(), userAgent: UA, pages: manifest }, null, 2));
  console.log(`\nDone: ${Object.keys(manifest).length} pages, ${failures.length} failures.`);
  for (const f of failures) console.log(`  failed ${f}`);
  if (!Object.keys(manifest).length) process.exit(1);
}

await main();
