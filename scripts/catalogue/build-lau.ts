/**
 * Build fixtures/catalogue/lau.json from a crawl (scripts/catalogue/crawl-lau.ts):
 *
 *   npx tsx scripts/catalogue/build-lau.ts --year auto
 *
 * Writes the dataset and a review report only when something changed.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { blocksToSections, htmlToBlocks } from '../../src/catalogue/html.js';
import { parseLauCourses } from '../../src/catalogue/lau.js';
import type { CatalogueCourse, CatalogueData, CataloguePage } from '../../src/catalogue/types.js';
import { arg, writeDataset } from './common.js';

const requested = arg('year', 'auto');
const YEAR = requested === 'auto' ? readFileSync(join('.cache', 'lau-catalogue', 'latest-year'), 'utf8').trim() : requested;
const CACHE = join('.cache', 'lau-catalogue', YEAR);

interface CachedPage {
  url: string;
  slug: string;
  kind: 'program' | 'courses' | 'general';
  title: string;
  fetchedAt: string;
  html: string;
}

const manifest = JSON.parse(readFileSync(join(CACHE, 'manifest.json'), 'utf8')) as { crawledAt: string };
const cached = readdirSync(join(CACHE, 'pages'))
  .sort()
  .map((f) => JSON.parse(readFileSync(join(CACHE, 'pages', f), 'utf8')) as CachedPage);

const courses: Record<string, CatalogueCourse> = {};
for (const p of cached.filter((x) => x.kind === 'courses')) for (const c of parseLauCourses(p.html)) courses[c.code] ??= c;
const knownSubjects = new Set(Object.keys(courses).map((c) => c.split(' ')[0]!));

const pages: CataloguePage[] = [];
const skipped: string[] = [];
for (const p of cached.filter((x) => x.kind !== 'courses')) {
  const title = p.title.replace(/\s+/g, ' ').trim();
  const { sections, programs } = blocksToSections(p.slug, htmlToBlocks(p.html), knownSubjects, p.kind === 'program' ? { program: title } : {});
  // Liberal Arts pages are general education throughout.
  const kept = p.kind === 'general' ? sections.map((s) => ({ ...s, kind: 'general-education' as const })) : sections;
  if (!kept.length) {
    skipped.push(p.slug);
    continue;
  }
  pages.push({ id: p.slug, title, faculty: 'LAU', url: p.url, programs, sections: kept });
}

const data: CatalogueData = {
  institution: 'LAU',
  year: YEAR,
  title: `LAU Academic Catalog ${YEAR.replace('-', '–')}`,
  url: `https://catalog.lau.edu.lb/${YEAR}/`,
  fetchedAt: manifest.crawledAt,
  notice: `© Lebanese American University. From LAU's Academic Catalog ${YEAR} (catalog.lau.edu.lb), for non-commercial student use.`,
  pages,
  courses: Object.fromEntries(Object.entries(courses).sort(([a], [b]) => a.localeCompare(b))),
};

const sectionCount = pages.reduce((n, p) => n + p.sections.length, 0);
const referenced = new Set(pages.flatMap((p) => p.sections.flatMap((s) => s.courses)));
const missing = [...referenced].filter((c) => !courses[c]).sort();
const warnings: string[] = [];
if (Object.keys(courses).length < 500) warnings.push(`Only ${Object.keys(courses).length} LAU course descriptions were parsed; the course pages may have changed layout.`);
if (pages.length < 40) warnings.push(`Only ${pages.length} LAU program pages had requirement sections; check the report.`);
const report = [
  `# LAU catalogue ${YEAR}: build report`,
  '',
  `Crawled ${manifest.crawledAt}. ${pages.length} program pages, ${sectionCount} sections, ${Object.keys(courses).length} course descriptions.`,
  '',
  `Courses named in requirements but without a description (${missing.length}): ${missing.join(', ') || 'none'}`,
  '',
  `Pages left out (no requirement sections): ${skipped.join(', ') || 'none'}`,
  '',
  '## Pages',
  '',
  ...pages.flatMap((p) => [
    `### ${p.title} (${p.id})`,
    '',
    ...p.sections.map((s) => `- [${s.kind}] ${s.heading}${s.context && s.context !== p.title ? ` (${s.context})` : ''}: ${s.courses.length} courses${s.patterns.length ? `, patterns ${s.patterns.join(' ')}` : ''}`),
    '',
  ]),
].join('\n');
console.log(`LAU ${YEAR}: ${pages.length} pages, ${sectionCount} sections, ${Object.keys(courses).length} courses.`);
writeDataset(join('fixtures', 'catalogue', 'lau.json'), data, report, warnings);
