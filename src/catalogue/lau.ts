/**
 * LAU's online Academic Catalog (catalog.lau.edu.lb/<year>/): one page per program under
 * /undergraduate/programs/ and one course-description page per subject under /courses/.
 * Course entries look like:
 *
 *   <h3>CSC243 Introduction to Object-Oriented Programming</h3>
 *   <h4>[3–0, 3 cr.]</h4>
 *   <p>This course introduces ...</p>
 *   <p><em>Prerequisite: CSC243.</em></p>
 */
import * as cheerio from 'cheerio';
import { prerequisiteOf } from './pdf.js';
import type { CatalogueCourse } from './types.js';

const clean = (s: string) =>
  s
    .replace(/[\u200b\u200c\u200d\ufeff]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

/** A page's main content without navigation, and its title. */
export function mainContent(html: string): { title: string; html: string } {
  const $ = cheerio.load(html);
  $('script,style,noscript,nav,header,footer,form,iframe,[role=navigation]').remove();
  let el: ReturnType<typeof $> | null = null;
  for (const sel of ['main', '[role=main]', '#content', '#main-content', '.content', 'article', '#main']) {
    const c = $(sel).first();
    if (c.length && clean(c.text()).length > 150) {
      el = c;
      break;
    }
  }
  const title = clean($('h1').first().text()) || clean($('title').text()).split('|')[0]!.trim();
  return { title, html: (el ?? $('body')).html() ?? '' };
}

const COURSE_HEAD = /^([A-Z]{2,4})\s?(\d{3}[A-Z]?)\s*[-–:]?\s+(\S.*)$/;
/** "[3–0, 3 cr.]" (lecture–lab hours, then credits) or "(3 cr.)". */
const CREDITS = /^[[(]?\s*(?:\d+(?:\.\d+)?\s*[-–]\s*\d+(?:\.\d+)?\s*,\s*)?(\d+(?:\.\d+)?(?:\s*[-–]\s*\d+(?:\.\d+)?)?)\s*cr\.?\s*[\])]?$/i;

export function parseLauCourses(html: string): CatalogueCourse[] {
  const $ = cheerio.load(html);
  const out = new Map<string, CatalogueCourse>();
  $('h2,h3,h4').each((_, h) => {
    const m = COURSE_HEAD.exec(clean($(h).text()));
    if (!m) return;
    const level = Number(h.tagName[1]);
    let credits: string | undefined;
    const body: string[] = [];
    for (let el = $(h).next(); el.length; el = el.next()) {
      const tag = (el.prop('tagName') as string | undefined)?.toLowerCase() ?? '';
      if (/^h[1-6]$/.test(tag) && Number(tag[1]) <= level) break;
      const t = clean(el.text());
      if (!t) continue;
      const cr = CREDITS.exec(t);
      if (!credits && cr) {
        credits = cr[1]!.replace(/\s+/g, '');
        continue;
      }
      if (/^h[1-6]$/.test(tag) && COURSE_HEAD.test(t)) break;
      body.push(t);
    }
    const code = `${m[1]} ${m[2]!.toUpperCase()}`;
    const description = body.join(' ');
    const prior = out.get(code);
    if (prior && prior.description.length >= description.length) return;
    const prerequisites = prerequisiteOf(description, 'pre');
    const corequisites = prerequisiteOf(description, 'co');
    out.set(code, {
      code,
      title: m[3]!.trim(),
      ...(credits ? { credits } : {}),
      description,
      ...(prerequisites ? { prerequisites } : {}),
      ...(corequisites ? { corequisites } : {}),
      faculty: 'LAU',
    });
  });
  return [...out.values()];
}
