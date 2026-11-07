/**
 * AUB department websites: the lists and documents departments publish beside the catalogue,
 * such as approved science or technical electives, minors, concentrations and focus areas.
 *
 *   npx tsx scripts/catalogue/crawl-aub-depts.ts            (all faculties)
 *   npx tsx scripts/catalogue/crawl-aub-depts.ts --faculty msfea
 *
 * Department sites are SharePoint sites whose pages load most of their content in the browser,
 * from the site's lists and document libraries. AUB gave permission (by email to the project
 * owner, November 2026) to collect these pages, including that list and library content, which
 * robots.txt would otherwise keep crawlers away from (the reads use query strings).
 *
 * Read-only GET requests to public pages, one at a time with a pause, with an identifying
 * User-Agent. Nothing behind a login. Writes .cache/aub-depts/, which build-aub.ts reads.
 *
 * Content is (c) American University of Beirut (https://www.aub.edu.lb/Pages/CopyRight.aspx).
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import * as cheerio from 'cheerio';
import { AUB_FACULTIES, type DepartmentItem, GRADUATE_TITLE, NOT_A_LIST, TOPIC, aubPath, documentText, siteOf as siteOfAny, titleFromFileName } from '../../src/catalogue/depts.js';
import { blocksToText, htmlToBlocks } from '../../src/catalogue/html.js';
import { UA, arg, sleep } from './common.js';

const ORIGIN = 'https://www.aub.edu.lb';
const DELAY_MS = Number(arg('delay', '2500'));
const MAX_REQUESTS = Number(arg('max', '2000'));
const ONLY = arg('faculty', '');
const FACULTIES = AUB_FACULTIES.filter((f) => !ONLY || f === ONLY);
const siteOf = (path: string) => siteOfAny(path, FACULTIES);
const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/\.[a-z0-9]+$/, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
const OUT = join('.cache', 'aub-depts');
/** Web parts (AUB's page script) that show a document library rather than a list. */
const LIBRARY_PARTS = new Set(['topboxes', 'resourcelinks', 'tileslisting', 'cardslisting', 'scrollcards', 'programssearch']);
/** Web parts that only show links: boxes, tiles and cards. */
const LINK_PARTS = new Set(['topboxes', 'resourcelinks', 'tileslisting', 'cardslisting', 'scrollcards']);
/** Lists that never hold course lists. */
const SKIP_LISTS = /calendar|news|event|announcement|slider|gallery|photo|video|faculty|staff|people|contact|testimonial|partner|sponsor/i;
/** Documents worth reading: lists of approved or elective courses. */
const DOC_TOPIC = /elective|course.?list|list.?of.?courses/i;

export interface DeptSite {
  web: string;
  title: string;
  url: string;
}

interface QueuedPage {
  path: string;
  /** Link text that led here. */
  label: string;
}

let requests = 0;
const failures: string[] = [];

async function get(path: string, accept: string): Promise<Response | null> {
  if (requests >= MAX_REQUESTS) return null;
  if (requests > 0) await sleep(DELAY_MS);
  requests++;
  try {
    const res = await fetch(ORIGIN + path, { headers: { 'user-agent': UA, accept }, redirect: 'follow', signal: AbortSignal.timeout(60_000) });
    if (!res.ok && res.status !== 404) failures.push(`${path}: HTTP ${res.status}`);
    return res.ok ? res : null;
  } catch (e) {
    failures.push(`${path}: ${(e as Error).message}`);
    return null;
  }
}

const getJson = async (path: string) => {
  const res = await get(path, 'application/json;odata=nometadata');
  return res ? ((await res.json()) as { value?: Record<string, unknown>[] }) : null;
};

const COURSE = /\b[A-Z]{3,4}\s?\d{3}[A-Z]?\b/g;
const courseCount = (text: string) => new Set(text.match(COURSE) ?? []).size;

/** Text and links of one SharePoint list item, whatever its list's fields are called. */
function itemContent(item: Record<string, unknown>, base: string): { title: string; html: string; links: { path: string; label: string }[] } {
  const title = String(item.Title ?? '').replace(/[\u200b]/g, '').trim();
  let html = '';
  const links: { path: string; label: string }[] = [];
  for (const [key, value] of Object.entries(item)) {
    if (typeof value === 'string') {
      if (/<(?:p|div|ul|ol|table|br|span|a)\b/i.test(value)) html += `\n${value}`;
      else if (/url|link/i.test(key) && /^(?:https?:|\/)/i.test(value)) {
        const p = aubPath(value.split(',')[0]!, base);
        if (p) links.push({ path: p, label: title });
      }
    } else if (value && typeof value === 'object' && typeof (value as { Url?: unknown }).Url === 'string') {
      const p = aubPath((value as { Url: string }).Url, base);
      if (p) links.push({ path: p, label: String((value as { Description?: unknown }).Description ?? title) });
    }
  }
  const $ = cheerio.load(html);
  $('a[href]').each((_, a) => {
    const p = aubPath($(a).attr('href')!, base);
    if (p) links.push({ path: p, label: $(a).text().trim() || title });
  });
  return { title, html, links };
}

async function main() {
  mkdirSync(join(OUT, 'docs'), { recursive: true });
  const manifestPath = join(OUT, 'manifest.json');
  // A run for one faculty keeps the others' items from the previous run.
  const previous = existsSync(manifestPath) ? (JSON.parse(readFileSync(manifestPath, 'utf8')) as { sites: DeptSite[]; items: DepartmentItem[] }) : { sites: [], items: [] };
  const keep = (web: string) => ONLY && !web.toLowerCase().startsWith(`/${ONLY}/`) && web.toLowerCase() !== `/${ONLY}`;
  const sites = new Map<string, DeptSite>(previous.sites.filter((s) => keep(s.web)).map((s) => [s.web.toLowerCase(), s]));
  const items = new Map<string, DepartmentItem>(previous.items.filter((i) => keep(i.web)).map((i) => [i.id, i]));

  const queue: QueuedPage[] = FACULTIES.map((f) => ({ path: `/${f}/Pages/default.aspx`, label: f }));
  const seenPages = new Set(queue.map((q) => q.path.toLowerCase()));
  // AUB's sitemap lists department homes and topic pages whose links are only drawn in the browser.
  const sitemap = await get('/html-pages-sitemap.xml', 'application/xml');
  const fromSitemap = sitemap ? [...(await sitemap.text()).matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => aubPath(m[1]!, ORIGIN)).filter((p): p is string => !!p) : [];
  for (const p of fromSitemap) {
    const site = siteOf(p);
    if (site && ((site.depth === 1 && /^default\.aspx$/i.test(site.page)) || TOPIC.test(site.page)) && !seenPages.has(p.toLowerCase())) {
      seenPages.add(p.toLowerCase());
      queue.push({ path: p, label: 'sitemap' });
    }
  }
  if (!sitemap) console.log('No sitemap; finding sites from links only.');
  const seenDocs = new Set<string>();
  const docQueue: { path: string; label: string; web: string; page: string; modified?: string }[] = [];
  const enqueuePage = (path: string, label: string) => {
    const site = siteOf(path);
    if (!site || seenPages.has(path.toLowerCase())) return;
    // Site home pages, and other pages only when they look like a list of electives, a minor...
    if (!/^default\.aspx$/i.test(site.page) && !TOPIC.test(site.page) && !TOPIC.test(label)) return;
    seenPages.add(path.toLowerCase());
    queue.push({ path, label });
  };
  const enqueueDoc = (path: string, label: string, page: string, modified?: string) => {
    const name = path.split('/').pop()!;
    if (!/\.pdf$/i.test(name) || seenDocs.has(path.toLowerCase())) return;
    // Documents in a faculty's own sites only (not old catalogues on the Registrar's site), filed
    // under the site whose library holds them.
    const web = /^(.*?)\/(?:Documents|Shared Documents|SiteAssets)\//i.exec(path)?.[1];
    if (!web || !siteOf(`${web}/Pages/default.aspx`)) return;
    // Lists of electives only: minors and tracks are on the pages themselves, and PDFs about them
    // tend to be forms, memos or course descriptions.
    const words = `${titleFromFileName(name)} ${label}`;
    if (!DOC_TOPIC.test(words) || NOT_A_LIST.test(titleFromFileName(name)) || GRADUATE_TITLE.test(titleFromFileName(name))) return;
    seenDocs.add(path.toLowerCase());
    docQueue.push({ path, label, web, page, modified });
  };

  while (queue.length && requests < MAX_REQUESTS) {
    const { path, label } = queue.shift()!;
    const site = siteOf(path)!;
    const res = await get(encodeURI(path), 'text/html');
    if (!res) continue;
    const finalPath = aubPath(res.url, ORIGIN) ?? path;
    const $ = cheerio.load(await res.text());
    const pageTitle = $('title').text().replace(/[\u200b]/g, '').replace(/\s+/g, ' ').trim();
    const isHome = /^default\.aspx$/i.test(site.page);
    if (isHome) sites.set(site.web.toLowerCase(), { web: site.web, title: pageTitle, url: ORIGIN + finalPath });
    const siteTitle = sites.get(site.web.toLowerCase())?.title ?? pageTitle;
    console.log(`${String(requests).padStart(4)} page ${path} (${pageTitle})`);

    // The page's own rich text (topic pages such as "List of Approved Technical Electives").
    const content = $('div[id*="ControlWrapper_RichHtmlField"]')
      .toArray()
      .map((el) => $(el).html() ?? '')
      .join('\n<hr>\n');
    const contentText = blocksToText(htmlToBlocks(content));
    if (courseCount(contentText) >= 2 && (TOPIC.test(pageTitle) || TOPIC.test(site.page))) {
      const id = `${slug(site.web)}/page/${slug(site.page)}`;
      // "Entrepreneurship Initiative" is the Entrepreneurship-Track page: the file name says more.
      const title = TOPIC.test(pageTitle) ? pageTitle : titleFromFileName(site.page);
      items.set(id, { id, web: site.web, siteTitle, page: pageTitle, kind: 'page', title, url: ORIGIN + path, text: contentText });
    }

    // Links in the server-rendered page: navigation to department and program sites, topic pages, documents.
    $('a[href]').each((_, a) => {
      const p = aubPath($(a).attr('href')!, ORIGIN + path);
      if (!p) return;
      const text = $(a).text().replace(/\s+/g, ' ').trim();
      enqueuePage(p, text);
      enqueueDoc(p, text, pageTitle);
    });

    // Web parts: lists and libraries the page loads in the browser. Link-only parts (boxes, tiles,
    // cards) matter for finding sites, so they are read on faculty and department homes only.
    const parts = $('[listname], [linkslistname]')
      .toArray()
      .flatMap((el) => {
        const tag = el.tagName.toLowerCase();
        if (LINK_PARTS.has(tag) && site.depth > 1) return [];
        if (SKIP_LISTS.test(`${$(el).attr('listname') ?? ''} ${tag}`)) return [];
        const web = ($(el).attr('weburl') || site.web).trim().replace(/\/$/, '');
        if (!web.startsWith('/')) return []; // a web part showing another server's list
        const name = $(el).attr('listname')?.trim();
        const links = $(el).attr('linkslistname')?.trim();
        return [...(name ? [{ web, name, library: LIBRARY_PARTS.has(tag) }] : []), ...(links ? [{ web, name: links, library: false }] : [])];
      });
    for (const part of parts) {
      let data: { value?: Record<string, unknown>[] } | null = null;
      // Lists live under <site>/Lists/<name>, libraries at <site>/<name>; try the usual one first.
      const urls = [`${part.web}/Lists/${part.name}`, `${part.web}/${part.name}`];
      for (const listUrl of part.library ? urls.reverse() : urls) {
        data = await getJson(`${encodeURI(part.web)}/_api/web/GetList('${encodeURIComponent(listUrl.replace(/'/g, "''"))}')/items?$top=500`);
        if (data?.value) break;
      }
      for (const [i, raw] of (data?.value ?? []).entries()) {
        const { title, html, links } = itemContent(raw, ORIGIN + path);
        for (const l of links) {
          enqueuePage(l.path, l.label);
          enqueueDoc(l.path, l.label, pageTitle);
        }
        const text = blocksToText(htmlToBlocks(html));
        if (courseCount(text) < 2) continue;
        const id = `${slug(site.web)}/list/${slug(part.name)}/${slug(title) || i + 1}`;
        items.set(id, {
          id,
          web: site.web,
          siteTitle,
          page: pageTitle,
          kind: 'list-item',
          title,
          url: ORIGIN + path,
          ...(typeof raw.Modified === 'string' ? { modified: raw.Modified } : {}),
          text,
        });
      }
    }

    // The site's document library: approved-elective lists are often only linked from images or QR codes.
    if (isHome) {
      const files = await getJson(
        `${encodeURI(site.web)}/_api/web/GetFolderByServerRelativeUrl('${encodeURIComponent(`${site.web}/Documents`)}')/Files?$select=Name,ServerRelativeUrl,TimeLastModified`,
      );
      for (const f of files?.value ?? []) enqueueDoc(String(f.ServerRelativeUrl), '', pageTitle, String(f.TimeLastModified));
    }
  }

  // Documents: keep the ones whose text lists courses.
  for (const doc of docQueue) {
    if (requests >= MAX_REQUESTS) break;
    const name = doc.path.split('/').pop()!;
    const res = await get(encodeURI(doc.path), 'application/pdf');
    if (!res) continue;
    const file = join(OUT, 'docs', `${slug(doc.web)}--${slug(name)}.pdf`);
    writeFileSync(file, Buffer.from(await res.arrayBuffer()));
    let text = '';
    try {
      text = documentText(execFileSync('pdftotext', ['-layout', '-enc', 'UTF-8', file, '-'], { encoding: 'utf8' }));
    } catch (e) {
      failures.push(`${doc.path}: pdftotext failed (${(e as Error).message.split('\n')[0]})`);
      continue;
    }
    const n = courseCount(text);
    console.log(`${String(requests).padStart(4)} doc  ${doc.path} (${n} course codes${text.length < 40 ? ', no text layer' : ''})`);
    if (n < 2) continue;
    const site = sites.get(doc.web.toLowerCase());
    const id = `${slug(doc.web)}/doc/${slug(name)}`;
    items.set(id, {
      id,
      web: doc.web,
      siteTitle: site?.title ?? doc.page,
      page: doc.page,
      kind: 'document',
      title: titleFromFileName(name),
      url: ORIGIN + encodeURI(doc.path),
      ...(doc.modified ? { modified: doc.modified } : { modified: res.headers.get('last-modified') ?? undefined }),
      text,
    });
  }

  const out = {
    crawledAt: new Date().toISOString(),
    userAgent: UA,
    permission: 'AUB gave permission (by email to the project owner, November 2026) to collect department pages and the list content they load.',
    sites: [...sites.values()].sort((a, b) => a.web.localeCompare(b.web)),
    items: [...items.values()].sort((a, b) => a.id.localeCompare(b.id)),
  };
  writeFileSync(manifestPath, JSON.stringify(out, null, 1));
  console.log(`\nDone: ${requests} requests, ${out.sites.length} sites, ${out.items.length} items with course lists, ${failures.length} failures${queue.length ? `, ${queue.length} pages left (raise --max)` : ''}.`);
  for (const f of failures) console.log(`  failed ${f}`);
  // A crawl that mostly failed would drop lists from the dataset: fail the run instead.
  if (!out.items.length || failures.length > requests / 5) {
    console.error('Too many failures, or no lists found: not trusting this crawl.');
    process.exit(1);
  }
}

await main();
