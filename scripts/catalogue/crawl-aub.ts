/**
 * Polite crawler for AUB's public undergraduate catalogue, plus department pages the
 * catalogue links to about electives, concentrations, tracks and minors.
 *
 *   npx tsx scripts/catalogue/crawl-aub.ts --year auto    (or e.g. --year 2026-27)
 *
 * - Obeys https://www.aub.edu.lb/robots.txt, identifies itself, one request at a time with a pause.
 * - Saves each page's main content (not the site chrome) to .cache/aub-catalogue/<year>/pages/,
 *   and a manifest with content hashes, so a re-run reports which pages changed.
 * - Behind an HTTPS proxy, run with NODE_USE_ENV_PROXY=1 so fetch uses it.
 *
 * Content is © American University of Beirut. AUB's website terms allow non-commercial copying
 * with an AUB copyright notice (https://www.aub.edu.lb/Pages/CopyRight.aspx).
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import * as cheerio from 'cheerio';
import { UA, arg, loadRobots, newestYear, sleep } from './common.js';
import { EARLIER_PAGES } from './earlier-pages.js';

const DELAY_MS = Number(arg('delay', '2500'));
const MAX_PAGES = Number(arg('max', '700'));
const ORIGIN = 'https://www.aub.edu.lb';
const requested = arg('year', 'auto');
// "auto": the newest catalogue AUB has published (next year's appears over the summer).
const YEAR = requested === 'auto' ? await newestYear('short', (y) => `${ORIGIN}/Registrar/catalogue${y}/ug/Pages/default.aspx`) : requested;
if (!/^\d{4}-\d{2}$/.test(YEAR)) throw new Error('--year must be "auto" or look like 2026-27');
const PREFIX = `/Registrar/catalogue${YEAR}/ug/Pages/`;
const OUT = join('.cache', 'aub-catalogue', YEAR);
const FACULTIES = ['fas', 'msfea', 'osb', 'fafs', 'fhs', 'hson'];
/** Outside the catalogue, only follow department pages that look like these. */
const EXTERNAL_TOPIC = /elective|concentration|track|focus|minor|emphasis|option/i;
/**
 * Department pages with lists the catalogue only describes ("12 credits of technical electives...")
 * without linking to them. scripts/catalogue/build.ts files each under its program.
 */
export const EXTRA_PAGES = ['https://www.aub.edu.lb/msfea/iem/IE-BE/Pages/technical-electives.aspx'];
const EXTRA_ONLY = process.argv.includes('--extra-only');

export interface CachedPage {
  url: string;
  slug: string;
  title: string;
  fetchedAt: string;
  external: boolean;
  /** Set for a page from an earlier catalogue (EARLIER_PAGES), e.g. "2025-26". */
  catalogueYear?: string;
  /** Main content HTML only. */
  html: string;
}
interface ManifestEntry {
  url: string;
  slug: string;
  title: string;
  sha256: string;
  bytes: number;
  fetchedAt: string;
  catalogueYear?: string;
}

function slugFor(url: URL, external: boolean): string {
  const name = url.pathname.split('/').pop()!.replace(/\.aspx$/i, '').toLowerCase();
  if (!external) return name;
  return 'ext-' + url.pathname.toLowerCase().replace(/\.aspx$/, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

function normalize(href: string, base: string): URL | null {
  try {
    const u = new URL(href, base);
    if (u.origin !== ORIGIN || u.search || !/\.aspx$/i.test(u.pathname)) return null;
    u.hash = '';
    return u;
  } catch {
    return null;
  }
}

async function main() {
  mkdirSync(join(OUT, 'pages'), { recursive: true });
  const allowed = await loadRobots(ORIGIN);
  writeFileSync(join('.cache', 'aub-catalogue', 'latest-year'), YEAR);
  console.log(`AUB catalogue ${YEAR}`);
  const manifestPath = join(OUT, 'manifest.json');
  const previous: Record<string, ManifestEntry> = existsSync(manifestPath) ? JSON.parse(readFileSync(manifestPath, 'utf8')).pages : {};

  const queue: { url: URL; external: boolean }[] = [];
  const seen = new Set<string>();
  const enqueue = (u: URL | null, external: boolean) => {
    if (!u || seen.has(u.href.toLowerCase())) return;
    if (!allowed(u.pathname + u.search)) {
      console.log(`  robots.txt disallows ${u.pathname}`);
      return;
    }
    seen.add(u.href.toLowerCase());
    queue.push({ url: u, external });
  };
  if (!EXTRA_ONLY) {
    enqueue(new URL(`${ORIGIN}${PREFIX}default.aspx`), false);
    for (const f of FACULTIES) enqueue(new URL(`${ORIGIN}${PREFIX}${f}.aspx`), false);
  }
  for (const u of EXTRA_PAGES) enqueue(new URL(u), true);

  // --extra-only refreshes the extra pages and keeps the rest of the previous crawl.
  const pages: Record<string, ManifestEntry> = EXTRA_ONLY ? { ...previous } : {};
  const failures: string[] = [];
  /** Faculty catalogue PDFs ("07fugfas.pdf"): the published source of course descriptions. */
  const pdfs = new Set<string>();
  let fetched = 0;
  while (queue.length && fetched < MAX_PAGES) {
    const { url, external } = queue.shift()!;
    if (fetched > 0) await sleep(DELAY_MS);
    fetched++;
    let html: string;
    try {
      const res = await fetch(url, { headers: { 'user-agent': UA, accept: 'text/html' }, redirect: 'follow', signal: AbortSignal.timeout(30_000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      html = await res.text();
    } catch (e) {
      failures.push(`${url.pathname}: ${(e as Error).message}`);
      continue;
    }
    const $ = cheerio.load(html);
    // SharePoint publishing pages: the text lives in one or more rich HTML fields (page content, sections).
    const content = $('div[id*="ControlWrapper_RichHtmlField"]');
    const title = ($('#pageTitle').text() || $('title').text()).replace(/\s+/g, ' ').trim();
    const slug = slugFor(url, external);
    const contentHtml = content
      .toArray()
      .map((el) => $(el).html() ?? '')
      .filter((h) => h.trim())
      .join('\n<hr>\n');
    const page: CachedPage = { url: url.href, slug, title, fetchedAt: new Date().toISOString(), external, html: contentHtml };
    writeFileSync(join(OUT, 'pages', `${slug}.json`), JSON.stringify(page));
    pages[slug] = {
      url: url.href,
      slug,
      title,
      sha256: createHash('sha256').update(contentHtml).digest('hex'),
      bytes: contentHtml.length,
      fetchedAt: page.fetchedAt,
    };
    console.log(`${String(fetched).padStart(3)} ${slug} (${contentHtml.length} B) ${title}`);
    if (external) continue; // one hop outside the catalogue only

    // Catalogue pages: follow every catalogue link on the page (navigation included).
    $('a[href]').each((_, a) => {
      const href = $(a).attr('href')!;
      const u = normalize(href, url.href);
      if (u && u.pathname.toLowerCase().startsWith(PREFIX.toLowerCase())) enqueue(u, false);
      try {
        const pdf = new URL(href, url.href);
        if (pdf.origin === ORIGIN && new RegExp(`^/Registrar/catalogue${YEAR}/ug/Documents/\\d{2}fug[a-z]+\\.pdf$`, 'i').test(pdf.pathname)) pdfs.add(pdf.pathname);
      } catch {
        /* not a URL */
      }
    });
    // Department pages linked from the content about electives, concentrations, tracks, minors.
    content.find('a[href]').each((_, a) => {
      const u = normalize($(a).attr('href')!, url.href);
      if (!u || u.pathname.toLowerCase().startsWith('/registrar/')) return;
      if (EXTERNAL_TOPIC.test(u.pathname) || EXTERNAL_TOPIC.test($(a).text())) enqueue(u, true);
    });
  }

  // The faculty PDFs, for course descriptions (the web pages load them through a robots-disallowed service).
  mkdirSync(join(OUT, 'pdf'), { recursive: true });
  for (const path of [...pdfs].sort()) {
    if (!allowed(path)) continue;
    await sleep(DELAY_MS);
    try {
      const res = await fetch(`${ORIGIN}${path}`, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(180_000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const file = join(OUT, 'pdf', path.split('/').pop()!.toLowerCase());
      writeFileSync(file, Buffer.from(await res.arrayBuffer()));
      rmSync(file.replace(/\.pdf$/, '.txt'), { force: true }); // re-extract the text from the new PDF
      console.log(`pdf ${path}`);
    } catch (e) {
      failures.push(`${path}: ${(e as Error).message}`);
    }
  }

  // Pages from an earlier catalogue, for programs the newest one lacks (earlier-pages.ts).
  for (const { year, url: href } of EARLIER_PAGES) {
    const url = new URL(href);
    const slug = slugFor(url, false);
    if (pages[slug] && !pages[slug]!.catalogueYear) {
      console.log(`${slug}: now in the ${YEAR} catalogue; the ${year} copy is no longer used.`);
      continue;
    }
    if (!allowed(url.pathname)) {
      failures.push(`${url.pathname}: disallowed by robots.txt`);
      continue;
    }
    await sleep(DELAY_MS);
    try {
      const res = await fetch(url, { headers: { 'user-agent': UA, accept: 'text/html' }, redirect: 'follow', signal: AbortSignal.timeout(30_000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const $ = cheerio.load(await res.text());
      const html = $('div[id*="ControlWrapper_RichHtmlField"]')
        .toArray()
        .map((el) => $(el).html() ?? '')
        .filter((h) => h.trim())
        .join('\n<hr>\n');
      if (!html) throw new Error('no page content');
      const title = ($('#pageTitle').text() || $('title').text()).replace(/\s+/g, ' ').trim();
      const page: CachedPage = { url: url.href, slug, title, fetchedAt: new Date().toISOString(), external: false, catalogueYear: year, html };
      writeFileSync(join(OUT, 'pages', `${slug}.json`), JSON.stringify(page));
      pages[slug] = { url: url.href, slug, title, sha256: createHash('sha256').update(html).digest('hex'), bytes: html.length, fetchedAt: page.fetchedAt, catalogueYear: year };
      console.log(`earlier ${slug} (${html.length} B) ${title}, from the ${year} catalogue`);
    } catch (e) {
      failures.push(`${url.pathname}: ${(e as Error).message}`);
    }
  }

  const changed = Object.values(pages).filter((p) => previous[p.slug] && previous[p.slug]!.sha256 !== p.sha256).map((p) => p.slug);
  const added = Object.keys(pages).filter((s) => !previous[s]);
  const removed = Object.keys(previous).filter((s) => !pages[s]);
  writeFileSync(manifestPath, JSON.stringify({ year: YEAR, crawledAt: new Date().toISOString(), userAgent: UA, pages }, null, 2));
  console.log(`\nDone: ${Object.keys(pages).length} pages, ${failures.length} failures, ${queue.length} left in queue.`);
  if (Object.keys(previous).length) console.log(`Changed: ${changed.join(', ') || 'none'}\nNew: ${added.join(', ') || 'none'}\nGone: ${removed.join(', ') || 'none'}`);
  for (const f of failures) console.log(`  failed ${f}`);
}

await main();
