/**
 * Polite crawler for AUB's public undergraduate catalogue, plus department pages the
 * catalogue links to about electives, concentrations, tracks and minors.
 *
 *   npx tsx scripts/catalogue/crawl.ts --year 2026-27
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
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import * as cheerio from 'cheerio';

const arg = (name: string, fallback: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1]! : fallback;
};
const YEAR = arg('year', '2026-27');
const DELAY_MS = Number(arg('delay', '2500'));
const MAX_PAGES = Number(arg('max', '700'));
if (!/^\d{4}-\d{2}$/.test(YEAR)) throw new Error('--year must look like 2026-27');

const ORIGIN = 'https://www.aub.edu.lb';
const PREFIX = `/Registrar/catalogue${YEAR}/ug/Pages/`;
const UA = 'LebanonCoursePlannerBot/0.1 (+https://lebanon-course-planner.vercel.app; student timetable planner)';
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
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Minimal robots.txt: rules for "User-agent: *" (and ours), with * and $ wildcards. */
async function loadRobots(): Promise<(pathAndQuery: string) => boolean> {
  const res = await fetch(`${ORIGIN}/robots.txt`, { headers: { 'user-agent': UA } });
  if (!res.ok) throw new Error(`robots.txt: HTTP ${res.status}`);
  const rules: { allow: boolean; re: RegExp; len: number }[] = [];
  let applies = false;
  for (const line of (await res.text()).split(/\r?\n/)) {
    const [k, ...rest] = line.replace(/#.*/, '').split(':');
    const key = k?.trim().toLowerCase();
    const value = rest.join(':').trim();
    if (key === 'user-agent') applies = value === '*' || UA.toLowerCase().startsWith(value.toLowerCase());
    else if (applies && (key === 'disallow' || key === 'allow') && value) {
      const pattern = value.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\\\$$/, '$').replace(/\*/g, '.*');
      rules.push({ allow: key === 'allow', re: new RegExp('^' + pattern), len: value.length });
    }
  }
  return (p) => {
    const hits = rules.filter((r) => r.re.test(p)).sort((a, b) => b.len - a.len);
    return hits.length === 0 || hits[0]!.allow;
  };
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
  const allowed = await loadRobots();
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
      const u = normalize($(a).attr('href')!, url.href);
      if (u && u.pathname.toLowerCase().startsWith(PREFIX.toLowerCase())) enqueue(u, false);
    });
    // Department pages linked from the content about electives, concentrations, tracks, minors.
    content.find('a[href]').each((_, a) => {
      const u = normalize($(a).attr('href')!, url.href);
      if (!u || u.pathname.toLowerCase().startsWith('/registrar/')) return;
      if (EXTERNAL_TOPIC.test(u.pathname) || EXTERNAL_TOPIC.test($(a).text())) enqueue(u, true);
    });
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
