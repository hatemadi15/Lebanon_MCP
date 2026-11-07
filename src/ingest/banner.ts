import { buildSnapshot } from '../domain/catalog.js';
import type { CatalogSnapshot, Term } from '../domain/types.js';
import type { BannerClient } from '../sources/banner/client.js';
import { parseSectionDetail, parseSectionListing, parseSubjects, parseTerms } from '../sources/banner/parse.js';

const DUMMIES: [string, string][] = ['sel_subj', 'sel_day', 'sel_schd', 'sel_insm', 'sel_camp', 'sel_levl', 'sel_sess', 'sel_instr', 'sel_ptrm', 'sel_attr'].map(
  (k) => [k, 'dummy'],
);

export function listingForm(termCode: string, subject: string): [string, string][] {
  return [
    ['term_in', termCode],
    ...DUMMIES,
    ['sel_subj', subject],
    ['sel_crse', ''],
    ['sel_title', ''],
    ['sel_schd', '%'],
    ['sel_from_cred', ''],
    ['sel_to_cred', ''],
    ['sel_ptrm', '%'],
    ['sel_instr', '%'],
    ['sel_attr', '%'],
    ['sel_camp', '%'],
    ['sel_levl', '%'],
    ['sel_insm', '%'],
    ['sel_sess', '%'],
    ['begin_hh', '0'],
    ['begin_mi', '0'],
    ['begin_ap', 'a'],
    ['end_hh', '0'],
    ['end_mi', '0'],
    ['end_ap', 'a'],
  ];
}

export interface IngestOptions {
  termCode: string;
  /** Limit to some subjects (for testing); default all. */
  subjects?: string[];
  /** Fetch one detail page per section for seat counts (one request each). */
  withSeats?: boolean;
  log?: (msg: string) => void;
}

/** Pull one term from Banner into a normalized snapshot. Network access goes through the polite client. */
export async function ingestBannerTerm(client: BannerClient, opts: IngestOptions): Promise<{ terms: Term[]; snapshot: CatalogSnapshot }> {
  const log = opts.log ?? (() => undefined);
  const startedAt = new Date().toISOString();
  const terms = parseTerms(await client.page('bwckschd.p_disp_dyn_sched'));
  const term = terms.find((t) => t.code === opts.termCode);
  if (!term) throw new Error(`Term ${opts.termCode} is not listed by Banner`);

  const form = await client.page('bwckgens.p_proc_term_date', [
    ['p_calling_proc', 'bwckschd.p_disp_dyn_sched'],
    ['p_term', term.code],
  ]);
  const subjects = parseSubjects(form)
    .map((s) => s.code)
    .filter((c) => !opts.subjects || opts.subjects.includes(c));
  log(`${term.name}: ${subjects.length} subjects`);

  const sections = [];
  for (const subj of subjects) {
    const secs = parseSectionListing(await client.page('bwckschd.p_get_crse_unsec', listingForm(term.code, subj)), term.code);
    log(`  ${subj}: ${secs.length} sections`);
    sections.push(...secs);
  }
  if (opts.withSeats) {
    for (const s of sections) {
      Object.assign(s, parseSectionDetail(await client.page(`bwckschd.p_disp_detail_sched?term_in=${term.code}&crn_in=${s.crn}`)));
    }
  }
  return {
    terms,
    snapshot: buildSnapshot({
      institution: 'AUB',
      source: 'AUB Banner public class schedule',
      sourceUrl: `${client.baseUrl}/bwckschd.p_disp_dyn_sched`,
      term,
      fetchedAt: startedAt,
      sections,
    }),
  };
}
