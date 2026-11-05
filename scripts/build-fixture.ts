/**
 * Builds fixtures/aub/202710.json from the saved (redacted) Banner pages in
 * fixtures/aub/raw/202710. No network access.
 *
 *   npm run fixture:build
 */
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildSnapshot } from '../src/domain/catalog.js';
import { parseSectionDetail, parseSectionListing, parseTerms } from '../src/sources/banner/parse.js';

const TERM = '202710';
const RAW = join(import.meta.dirname, '..', 'fixtures', 'aub', 'raw', TERM);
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

const out = join(import.meta.dirname, '..', 'fixtures', 'aub', `${TERM}.json`);
writeFileSync(out, JSON.stringify({ terms, snapshot }, null, 1) + '\n');
console.log(`wrote ${out}: ${snapshot.courses.length} courses, ${snapshot.sections.length} sections, ${snapshot.linkRules.length} link rules`);
