/**
 * Build the bundled catalogue dataset from a crawl (scripts/catalogue/crawl.ts):
 *
 *   npx tsx scripts/catalogue/build.ts --year 2026-27
 *
 * Reads .cache/aub-catalogue/<year>/ (pages + faculty PDFs, extracted with pdftotext) and writes
 * fixtures/catalogue/aub-<year>.json plus a review report next to it. Review the report and the
 * JSON diff before committing: the parser is generic and AUB's pages vary.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { extractCourseRefs } from '../../src/catalogue/codes.js';
import { blocksToSections, blocksToText, htmlToBlocks } from '../../src/catalogue/html.js';
import { parseCourseDescriptions } from '../../src/catalogue/pdf.js';
import type { CatalogueCourse, CatalogueData, CataloguePage, CatalogueSection } from '../../src/catalogue/types.js';

const arg = (name: string, fallback: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1]! : fallback;
};
const YEAR = arg('year', '2026-27');
const CACHE = join('.cache', 'aub-catalogue', YEAR);
const OUT_DIR = join('fixtures', 'catalogue');
const FACULTIES: Record<string, string> = { fas: 'FAS', msfea: 'MSFEA', osb: 'OSB', fafs: 'FAFS', fhs: 'FHS', hson: 'HSON' };
const PDFS: Record<string, string> = { FAS: '07fugfas', MSFEA: '11fugmsfea', OSB: '12fugosb', FAFS: '09fugfafs', FHS: '08fugfhs', HSON: '10fughson' };
/** Subject codes owned by each faculty, used to pick the right entry when two PDFs describe a course. */
const HOME_FACULTY_HINT: Record<string, string> = { MATH: 'FAS', STAT: 'FAS', CHEM: 'FAS', BIOL: 'FAS', ECON: 'FAS', MCOM: 'FAS' };
/** Department pages (crawl.ts EXTRA_PAGES) and the program each list belongs to. */
const ATTACH: Record<string, { page: string; program: string }> = {
  'ext-msfea-iem-ie-be-pages-technical-electives': { page: 'msfea-iem', program: 'Bachelor of Engineering (BE) Major: Industrial Engineering' },
};

interface CachedPage {
  url: string;
  slug: string;
  title: string;
  fetchedAt: string;
  html: string;
}

const manifest = JSON.parse(readFileSync(join(CACHE, 'manifest.json'), 'utf8')) as { crawledAt: string };

// 1. Course descriptions from the faculty PDFs.
const courses: Record<string, CatalogueCourse> = {};
for (const [faculty, file] of Object.entries(PDFS)) {
  const pdf = join(CACHE, 'pdf', `${file}.pdf`);
  const txt = join(CACHE, 'pdf', `${file}.txt`);
  if (!existsSync(txt)) execFileSync('pdftotext', ['-enc', 'UTF-8', pdf, txt]);
  for (const c of parseCourseDescriptions(readFileSync(txt, 'utf8'), faculty)) {
    const prior = courses[c.code];
    const home = HOME_FACULTY_HINT[c.code.split(' ')[0]!];
    const better = !prior || (home ? c.faculty === home && prior.faculty !== home : c.description.length > prior.description.length);
    if (better) courses[c.code] = c;
  }
}
const knownSubjects = new Set(Object.keys(courses).map((c) => c.split(' ')[0]!));

// 2. Program pages: requirements, electives, tracks/concentrations, minors, general education.
const pages: CataloguePage[] = [];
const skippedPages: string[] = [];
const attached: { page: string; section: CatalogueSection }[] = [];
for (const file of readdirSync(join(CACHE, 'pages')).sort()) {
  const p = JSON.parse(readFileSync(join(CACHE, 'pages', file), 'utf8')) as CachedPage;
  const attach = ATTACH[p.slug];
  if (attach) {
    // A department list page: one electives section filed under its program.
    const text = blocksToText(htmlToBlocks(p.html));
    const title = p.title.replace(/[\u200b]/g, '').replace(/\s+/g, ' ').trim();
    attached.push({
      page: attach.page,
      section: { id: '', heading: `${title} (department website)`, context: attach.program, kind: 'electives', text, ...extractCourseRefs(text, knownSubjects), source: p.url },
    });
    continue;
  }
  const prefix = p.slug.split('-')[0]!;
  const faculty = FACULTIES[prefix];
  // Faculty pages only; course-list pages ("...coll") are filled in by script and come from the PDFs instead.
  if (!faculty || !p.slug.includes('-') || /coll$/.test(p.slug)) {
    skippedPages.push(p.slug);
    continue;
  }
  const parsed = blocksToSections(p.slug, htmlToBlocks(p.html), knownSubjects);
  const { programs } = parsed;
  parsed.sections = parsed.sections.flatMap((s) => splitMinorList(s, programs));
  // Faculty-wide pages ("fas-main") mix academic rules (load, residency, overload) and staff lists in with
  // faculty minors and electives; keep only the latter there. Department pages keep their requirements.
  const sections = /-main$/.test(p.slug) ? parsed.sections.filter((s) => s.kind !== 'requirements') : parsed.sections;
  sections.forEach((s, i) => (s.id = `${p.slug}#${i + 1}`));
  if (!sections.length) {
    skippedPages.push(p.slug);
    continue;
  }
  pages.push({ id: p.slug, title: p.title.replace(/[​]/g, '').replace(/\s+/g, ' ').trim(), faculty, url: p.url, programs, sections });
}

/**
 * A faculty-wide "Minors" section lists many minors as "Actuarial Science requires 18 credits: ...".
 * Split it into one section per minor so each can be found by name.
 */
function splitMinorList(section: CatalogueSection, programs: string[]): CatalogueSection[] {
  const START = /^([A-Z][^:.>]{2,70}?)(?:,\s*an interdisciplinary minor,)?\s+(?:requires|can be pursued|consists)\b/;
  const lines = section.text.split('\n');
  if (!/^minors$/i.test(section.heading) || lines.filter((l) => START.test(l)).length < 3) return [section];
  const out: CatalogueSection[] = [];
  let intro: string[] = [];
  let current: { name: string; lines: string[] } | null = null;
  const flush = () => {
    if (!current) return;
    const heading = `Minor in ${current.name.charAt(0).toUpperCase()}${current.name.slice(1)}`;
    const text = current.lines.join('\n');
    out.push({ ...section, heading, context: undefined, text, ...extractCourseRefs(text, knownSubjects) });
    if (!programs.includes(heading)) programs.push(heading);
  };
  for (const line of lines) {
    const m = START.exec(line);
    if (m) {
      flush();
      const name = m[1]!.replace(/,?\s*an interdisciplinary minor,?$/i, '').replace(/\s+for\s+\w+\s+majors,?$/i, '').replace(/[,\s]+$/, '');
      current = { name, lines: [line] };
    } else if (current) current.lines.push(line);
    else intro.push(line);
  }
  flush();
  return [{ ...section, text: intro.join('\n'), ...extractCourseRefs(intro.join('\n'), knownSubjects) }, ...out];
}

for (const { page, section } of attached) {
  const target = pages.find((p) => p.id === page);
  if (!target) throw new Error(`ATTACH target page ${page} not found`);
  target.sections.push({ ...section, id: `${page}#${target.sections.length + 1}` });
}

const data: CatalogueData = {
  institution: 'AUB',
  year: YEAR,
  title: `AUB Undergraduate Catalogue ${YEAR.replace('-', '–')}`,
  url: `https://www.aub.edu.lb/Registrar/catalogue${YEAR}/ug/Pages/default.aspx`,
  fetchedAt: manifest.crawledAt,
  notice: `© ${YEAR.slice(0, 4)} American University of Beirut. Copied for non-commercial student use under AUB's website copyright terms (https://www.aub.edu.lb/Pages/CopyRight.aspx).`,
  pages,
  courses: Object.fromEntries(Object.entries(courses).sort(([a], [b]) => a.localeCompare(b))),
};
mkdirSync(OUT_DIR, { recursive: true });
const outFile = join(OUT_DIR, `aub-${YEAR}.json`);
writeFileSync(outFile, JSON.stringify(data, null, 1) + '\n');

// 3. Review report.
const sectionCount = pages.reduce((n, p) => n + p.sections.length, 0);
const referenced = new Set(pages.flatMap((p) => p.sections.flatMap((s) => s.courses)));
const missing = [...referenced].filter((c) => !courses[c]).sort();
const lines = [
  `# AUB catalogue ${YEAR}: build report`,
  '',
  `Crawled ${manifest.crawledAt}. ${pages.length} program pages, ${sectionCount} sections, ${Object.keys(courses).length} course descriptions.`,
  '',
  `Courses named in requirements but without a description (${missing.length}): ${missing.join(', ') || 'none'}`,
  '',
  `Pages left out (no requirements, electives, tracks, minors or GE sections, or not a program page): ${skippedPages.join(', ')}`,
  '',
  '## Pages',
  '',
];
for (const p of pages) {
  lines.push(`### ${p.title} (${p.faculty}, ${p.id})`, '', `Programs: ${p.programs.join('; ') || '-'}`, '');
  for (const s of p.sections) lines.push(`- [${s.kind}] ${s.heading}${s.context ? ` (${s.context})` : ''}: ${s.courses.length} courses${s.excluded.length ? `, ${s.excluded.length} excluded` : ''}${s.patterns.length ? `, patterns ${s.patterns.join(' ')}` : ''}`);
  lines.push('');
}
writeFileSync(join(OUT_DIR, `aub-${YEAR}.report.md`), lines.join('\n'));
console.log(`Wrote ${outFile}: ${pages.length} pages, ${sectionCount} sections, ${Object.keys(courses).length} courses; ${missing.length} referenced courses lack a description.`);
