/**
 * Builds the catalog fixtures from saved source responses. No network access.
 *
 *   npm run fixture:build
 *
 * - fixtures/aub/202710.json         from the redacted Banner pages in fixtures/aub/raw/202710
 * - fixtures/resis/aub-202720.json   from the trimmed Resis sample in fixtures/resis/raw
 * - fixtures/resis/lau-202710.json
 */
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildSnapshot } from '../src/domain/catalog.js';
import { parseSectionDetail, parseSectionListing, parseTerms } from '../src/sources/banner/parse.js';
import { parseResisSemesters, resisToSnapshot, type ResisInstitution } from '../src/sources/resis/parse.js';

const FIX = join(import.meta.dirname, '..', 'fixtures');
const write = (path: string, data: unknown) => writeFileSync(path, JSON.stringify(data, null, 1) + '\n');

// ---- Banner (AUB Fall 2026-27) -------------------------------------------------------------------
{
  const TERM = '202710';
  const RAW = join(FIX, 'aub', 'raw', TERM);
  // Earliest fetch time of the saved pages (UTC). Update when the raw pages are refreshed.
  const FETCHED_AT = '2026-11-05T18:30:16Z';
  const terms = parseTerms(readFileSync(join(RAW, 'terms.html'), 'utf8'));
  const term = terms.find((t) => t.code === TERM);
  if (!term) throw new Error(`term ${TERM} not in terms.html`);
  const sections = readdirSync(RAW)
    .filter((f) => f.startsWith('listing-'))
    .sort()
    .flatMap((f) => parseSectionListing(readFileSync(join(RAW, f), 'utf8'), TERM));
  for (const f of readdirSync(RAW).filter((f) => f.startsWith('detail-'))) {
    const crn = /detail-(\d+)\.html/.exec(f)![1];
    const s = sections.find((x) => x.crn === crn);
    if (s) Object.assign(s, parseSectionDetail(readFileSync(join(RAW, f), 'utf8')));
  }
  const snapshot = buildSnapshot({
    institution: 'AUB',
    source: 'AUB Banner public class schedule (fixture snapshot)',
    sourceUrl: 'https://www-banner.aub.edu.lb/pls/weba/bwckschd.p_disp_dyn_sched',
    term,
    fetchedAt: FETCHED_AT,
    sections,
  });
  write(join(FIX, 'aub', `${TERM}.json`), { terms, snapshot });
  console.log(`aub/${TERM}.json: ${snapshot.courses.length} courses, ${snapshot.sections.length} sections`);
}

// ---- Resis (AUB Spring 2026-27, LAU Fall 2026) ----------------------------------------------------
for (const [uni, institution, code] of [['aub', 'AUB', '202720'], ['lau', 'LAU', '202710']] as [string, ResisInstitution, string][]) {
  const RAW = join(FIX, 'resis', 'raw');
  const semesters = parseResisSemesters(JSON.parse(readFileSync(join(RAW, `${uni}_semesters.json`), 'utf8')));
  const sem = semesters.find((s) => s.code === code)!;
  const terms = semesters.map((s) => ({ code: s.code, name: s.name, viewOnly: null }));
  const { snapshot, skipped } = resisToSnapshot({
    institution,
    term: { code: sem.code, name: sem.name, viewOnly: null },
    lastUpdate: sem.lastUpdate,
    data: JSON.parse(readFileSync(join(RAW, `${uni}_${code}.json`), 'utf8')),
  });
  snapshot.source += ' (fixture snapshot)';
  write(join(FIX, 'resis', `${uni}-${code}.json`), { terms, snapshot });
  console.log(`resis/${uni}-${code}.json: ${snapshot.courses.length} courses, ${snapshot.sections.length} sections, ${snapshot.linkRules.length} link rules, ${skipped} skipped`);
}
