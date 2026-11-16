/**
 * Build the bundled catalogue dataset from a crawl (scripts/catalogue/crawl.ts):
 *
 *   npx tsx scripts/catalogue/build-aub.ts --year auto    (the year crawl-aub.ts last crawled)
 *
 * Reads .cache/aub-catalogue/<year>/ (pages + faculty PDFs, extracted with pdftotext) and writes
 * fixtures/catalogue/aub.json plus a review report next to it, only when something changed.
 * Review the report and the JSON diff before merging: the parser is generic and AUB's pages vary.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { extractCourseRefs } from '../../src/catalogue/codes.js';
import { type DepartmentItem, type DepartmentResult, departmentSections } from '../../src/catalogue/depts.js';
import { type Block, blocksToSections, blocksToText, htmlToBlocks } from '../../src/catalogue/html.js';
import { parseCourseDescriptions } from '../../src/catalogue/pdf.js';
import type { CatalogueCourse, CatalogueData, CataloguePage, CatalogueSection } from '../../src/catalogue/types.js';
import { arg, writeDataset } from './common.js';
import { EARLIER_PAGES, type EarlierPage } from './earlier-pages.js';

const requested = arg('year', 'auto');
const YEAR = requested === 'auto' ? readFileSync(join('.cache', 'aub-catalogue', 'latest-year'), 'utf8').trim() : requested;
const CACHE = join('.cache', 'aub-catalogue', YEAR);
const OUT_FILE = join('fixtures', 'catalogue', 'aub.json');
const warnings: string[] = [];
const FACULTIES: Record<string, string> = { fas: 'FAS', msfea: 'MSFEA', osb: 'OSB', fafs: 'FAFS', fhs: 'FHS', hson: 'HSON' };
/** Faculty catalogue PDFs are named like "07fugfas.pdf" (the number can change between years). */
const PDF_FACULTY = /fug(fas|msfea|osb|fafs|fhs|hson)\.pdf$/i;
/** Subject codes owned by each faculty, used to pick the right entry when two PDFs describe a course. */
const HOME_FACULTY_HINT: Record<string, string> = { MATH: 'FAS', STAT: 'FAS', CHEM: 'FAS', BIOL: 'FAS', ECON: 'FAS', MCOM: 'FAS' };
/**
 * Notes we add where the catalogue refers to a list it does not publish. Tools show them as our
 * notes, not catalogue wording. Re-check them when a new catalogue comes out. (The chemical
 * engineering science-electives note is gone: the department publishes its approved list, which
 * crawl-aub-depts.ts collects.)
 */
const NOTES: { year: string; page: string; program: string; heading: string; text: string; source?: string }[] = [];

/** Department pages (crawl.ts EXTRA_PAGES) and the program each list belongs to. */
const ATTACH: Record<string, { page: string; program: string }> = {
  'ext-msfea-iem-ie-be-pages-technical-electives': { page: 'msfea-iem', program: 'Bachelor of Engineering (BE) Major: Industrial Engineering' },
};

interface CachedPage {
  url: string;
  slug: string;
  title: string;
  fetchedAt: string;
  /** A page from an earlier catalogue, for a program the newest one lacks (crawl-aub.ts EARLIER_PAGES). */
  catalogueYear?: string;
  html: string;
}

const manifest = JSON.parse(readFileSync(join(CACHE, 'manifest.json'), 'utf8')) as { crawledAt: string };

// 1. Course descriptions from the faculty PDFs.
const courses: Record<string, CatalogueCourse> = {};
const pdfFiles = existsSync(join(CACHE, 'pdf')) ? readdirSync(join(CACHE, 'pdf')).filter((f) => PDF_FACULTY.test(f)) : [];
const pdfFaculties = new Set(pdfFiles.map((f) => PDF_FACULTY.exec(f)![1]!.toUpperCase()));
const missingPdfs = Object.values(FACULTIES).filter((f) => !pdfFaculties.has(f));
if (missingPdfs.length) warnings.push(`No catalogue PDF for ${missingPdfs.join(', ')}: their course descriptions are missing.`);
for (const name of pdfFiles) {
  const faculty = PDF_FACULTY.exec(name)![1]!.toUpperCase();
  const pdf = join(CACHE, 'pdf', name);
  const txt = pdf.replace(/\.pdf$/i, '.txt');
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
const attached: { page: string; section: CatalogueSection; program?: string }[] = [];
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
  if (p.catalogueYear && p.catalogueYear !== YEAR) {
    // A page from an earlier catalogue (earlier-pages.ts): only the parts for the program it is kept for.
    const cfg = EARLIER_PAGES.find((e) => e.url.toLowerCase() === p.url.toLowerCase());
    if (!cfg || !faculty) {
      warnings.push(`${p.slug} (${p.catalogueYear} catalogue) has no entry in earlier-pages.ts; left out.`);
      skippedPages.push(p.slug);
      continue;
    }
    const sections = blocksToSections(p.slug, keepParts(p.slug, htmlToBlocks(p.html), cfg), knownSubjects, { program: cfg.program }).sections;
    sections.forEach((s, i) => (s.id = `${p.slug}#${i + 1}`));
    warnings.push(`${p.slug}: "${cfg.program}" comes from the ${p.catalogueYear} catalogue because the ${YEAR} one has no page for it. Check whether it does now.`);
    const title = `${p.title.replace(/[\u200b]/g, '').replace(/\s+/g, ' ').trim()} (${p.catalogueYear.replace('-', '–')} catalogue)`;
    pages.push({ id: p.slug, title, faculty, url: p.url, programs: [cfg.program], sections, catalogueYear: p.catalogueYear });
    continue;
  }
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
  const earlier = p.catalogueYear && p.catalogueYear !== YEAR ? { catalogueYear: p.catalogueYear } : {};
  if (earlier.catalogueYear) warnings.push(`${p.slug} comes from the ${earlier.catalogueYear} catalogue: the ${YEAR} one has no such page. Check whether it does now.`);
  pages.push({ id: p.slug, title: p.title.replace(/[\u200b]/g, '').replace(/\s+/g, ' ').trim(), faculty, url: p.url, programs, sections, ...earlier });
}

/** The blocks of an earlier page that belong to its program: each part runs from (or after) one heading up to another. */
function keepParts(slug: string, blocks: Block[], cfg: EarlierPage): Block[] {
  const norm = (t: string) => t.replace(/\s+/g, ' ').replace(/:$/, '').trim().toLowerCase();
  const at = (heading: string, start = 0) => blocks.findIndex((b, i) => i >= start && b.kind === 'heading' && norm(b.text) === norm(heading));
  return cfg.parts.flatMap((part) => {
    const head = at((part.after ?? part.from)!);
    const end = head < 0 ? -1 : at(part.until, head + 1);
    if (head < 0 || end < 0) {
      warnings.push(`${slug}: could not find "${part.after ?? part.from}" … "${part.until}"; that part is left out.`);
      return [];
    }
    return blocks.slice(part.after ? head + 1 : head, end);
  });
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

// 3. Lists from department websites (crawl-aub-depts.ts): approved science or technical electives,
// minors, focus areas... that the catalogue refers to without printing.
const DEPT_MANIFEST = join('.cache', 'aub-depts', 'manifest.json');
let departments: DepartmentResult = { added: [], skipped: [] };
if (existsSync(DEPT_MANIFEST)) {
  const dept = JSON.parse(readFileSync(DEPT_MANIFEST, 'utf8')) as { crawledAt: string; items: DepartmentItem[] };
  // Lists already filed by hand (ATTACH) are not added twice.
  const attachedUrls = new Set(attached.map((a) => a.section.source?.toLowerCase()));
  departments = departmentSections(pages, dept.items.filter((i) => !attachedUrls.has(i.url.toLowerCase())), knownSubjects);
  attached.push(...departments.added);
} else warnings.push('No department-website crawl (.cache/aub-depts): department lists such as approved science electives are missing. Run crawl-aub-depts.ts.');

for (const n of NOTES) {
  if (n.year !== YEAR) warnings.push(`The note "${n.heading}" was written for the ${n.year} catalogue; check it still holds for ${YEAR}.`);
  attached.push({
    page: n.page,
    section: { id: '', heading: n.heading, context: n.program, kind: 'electives', text: n.text, courses: [], excluded: [], patterns: [], source: n.source, editorial: true },
  });
}
for (const { page, section, program } of attached) {
  const target = pages.find((p) => p.id === page);
  if (!target) {
    warnings.push(`"${section.heading}" was not added: page ${page} is not in this catalogue (renamed?). Update ATTACH/NOTES in build-aub.ts.`);
    continue;
  }
  // A minor or track known only from its department's website becomes a program of the page.
  if (program && !target.programs.includes(program)) target.programs.push(program);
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

// 4. Review report.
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
  `## Department websites`,
  '',
  `Added (${departments.added.length}):`,
  ...departments.added.map((a) => `- ${a.page}: [${a.section.kind}] ${a.section.heading}${a.section.context ? ` (${a.program ? 'new program: ' : ''}${a.section.context})` : ''}: ${a.section.courses.length} courses, ${a.section.source}`),
  '',
  `Not added (${departments.skipped.length}):`,
  ...departments.skipped.map((s) => `- ${s.item}: ${s.reason}`),
  '',
  '## Pages',
  '',
];
for (const p of pages) {
  lines.push(`### ${p.title} (${p.faculty}, ${p.id}${p.catalogueYear ? `, from the ${p.catalogueYear} catalogue` : ''})`, '', `Programs: ${p.programs.join('; ') || '-'}`, '');
  for (const s of p.sections) lines.push(`- [${s.kind}] ${s.heading}${s.context ? ` (${s.context})` : ''}: ${s.courses.length} courses${s.excluded.length ? `, ${s.excluded.length} excluded` : ''}${s.patterns.length ? `, patterns ${s.patterns.join(' ')}` : ''}`);
  lines.push('');
}
console.log(`AUB ${YEAR}: ${pages.length} pages, ${sectionCount} sections, ${Object.keys(courses).length} courses; ${missing.length} referenced courses lack a description.`);
writeDataset(OUT_FILE, data, lines.join('\n'), warnings);
