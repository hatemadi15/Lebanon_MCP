import { McpServer, type AuthInfo, type CallToolResult } from '@modelcontextprotocol/server';
import { z } from 'zod';
import { PRIMARY_COMPONENT } from '../domain/catalog.js';
import { DAY_NAMES } from '../domain/types.js';
import type { CatalogRepository, Institution, TermInfo } from '../data/repository.js';
import { summarizeOffering } from '../data/memory.js';
import { findConflicts, unscheduledMeetings } from '../scheduler/conflicts.js';
import { checkComponents, pairingMap } from '../scheduler/components.js';
import { generateSchedules, normalizeCourseKey } from '../scheduler/generate.js';
import { formatMinutes } from '../domain/time.js';
import { compactSection, NOT_REGISTRATION, provenance, STORED_HERE } from './format.js';
import { CourseInput, CrnInput, DayInput, InstitutionInput, NameInput, TermInput, TimeInput } from './inputs.js';
import { snippet, type CatalogueStore, type ProgramMatch } from '../catalogue/store.js';
import { matchesPattern } from '../catalogue/codes.js';
import type { CataloguePage } from '../catalogue/types.js';

export const USER_SCOPE = 'schedules';

/** Tools that act on a signed-in user's data. The HTTP layer challenges for auth before these run. */
export const PROTECTED_TOOLS = new Set(['save_schedule', 'get_saved_schedules', 'delete_my_data']);

/** Every tool the full edition registers (the usage counter counts only these names). A test keeps it in step. */
export const TOOL_NAMES = new Set([
  'list_terms',
  'search_courses',
  'get_sections',
  'check_conflicts',
  'generate_schedules',
  ...PROTECTED_TOOLS,
  'find_programs',
  'get_program_requirements',
  'get_course_info',
  'search_catalogue',
  'list_course_attributes',
]);

export interface SavedSchedule {
  id: string;
  institution: string;
  termCode: string;
  name: string;
  crns: string[];
  createdAt: string;
}

/** User-data operations. Every call runs under that user's row-level-security context. */
export interface AccountStore {
  saveSchedule(userId: string, s: { institution: string; termCode: string; name: string; crns: string[] }): Promise<SavedSchedule>;
  listSchedules(userId: string, termCode?: string): Promise<SavedSchedule[]>;
  deleteAllData(userId: string): Promise<{ savedSchedulesDeleted: number }>;
}

export interface ServerDeps {
  catalog: CatalogRepository;
  accounts?: AccountStore;
  /** Builds the `WWW-Authenticate` challenge returned inside tool results (ChatGPT's linking trigger). */
  authChallenge?: () => string;
  /** Undergraduate catalogues (programs, electives, tracks, minors, GE, course descriptions), per university. */
  catalogues?: Partial<Record<Institution, CatalogueStore>>;
  /**
   * Serve only the tools that need no sign-in: the edition for plugin directories that list it as
   * "No authentication" (ChatGPT's). It has no saved schedules and keeps nothing about anyone.
   */
  publicOnly?: boolean;
  /**
   * How many of each university's newest terms with data are current (RESIS_TERMS_PER_UNI): the terms
   * schedules are built for. Older loaded terms are past, kept for history questions. Default 2.
   */
  currentTermsPerUni?: number;
}

const READ_ONLY = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false } as const;
const PUBLIC_META = { securitySchemes: [{ type: 'noauth' }] };
const PRIVATE_META = { securitySchemes: [{ type: 'oauth2', scopes: [USER_SCOPE] }] };

const json = (data: unknown): CallToolResult => ({
  content: [{ type: 'text', text: JSON.stringify(data) }],
  structuredContent: data as Record<string, unknown>,
});

const fail = (message: string, extra: Record<string, unknown> = {}): CallToolResult => ({
  isError: true,
  content: [{ type: 'text', text: message }],
  structuredContent: { error: message, ...extra },
});

const SECTION_KINDS = ['requirements', 'electives', 'track', 'minor', 'general-education'] as const;
/** A query that is a single course code, e.g. "EECE 503F" or "eece503f". */
const COURSE_CODE = /^\s*[A-Za-z]{2,5}\s*-?\s*\d{3}[A-Za-z]{0,2}\s*$/;
const SAME_NUMBER_NOTE =
  'Same course number with a different letter: these are separate courses (at AUB, EECE 503 letters are different special topics; an L is often a lab).';
/** Words in a free-text course query that signal a question about what counts for a program. */
const PROGRAM_WORDS = /\b(?:electives?|technical|major|minor|track|concentration|focus|program|requirements?|counts?|approved)\b/i;
const KindInput = z
  .enum(SECTION_KINDS)
  .describe('requirements (major/degree), electives (technical, science, approved lists), track (tracks, concentrations, focus areas), minor, general-education.');
const CATALOGUE_NOTE =
  "Official wording from the university's undergraduate catalogue, or from a department's website where a section is labelled so and gives its source (sections marked editorial are our notes). Students follow the catalogue of the year they entered and departments can approve exceptions, so confirm with your advisor.";
const NO_NTE_NOTE =
  " The 2026–27 catalogue does not use the term 'non-technical electives': programs list General Education categories instead (kind general-education); " +
  'find offered GE courses with search_courses(attribute=...) and list_course_attributes.';
const noCatalogue = (inst: Institution) =>
  inst === 'LAU'
    ? "LAU's catalogue is not loaded yet (LAU's website refuses our server's network; a refresh from another network is pending). Course search and schedules work for LAU."
    : 'The AUB catalogue is not loaded on this server.';
const CatalogueInstitution = InstitutionInput.describe('AUB or LAU (LAU once its catalogue is loaded). Defaults to AUB.');

const kindsOn = (page: CataloguePage) =>
  page.sections.reduce<Record<string, number>>((acc, sec) => ({ ...acc, [sec.kind]: (acc[sec.kind] ?? 0) + 1 }), {});
/**
 * A page taken from an earlier catalogue because the current one has no page for its program (AUB's
 * 2026-27 catalogue lacks the Computer Science and Engineering major): say which year, and why.
 */
const earlierCatalogue = (page: CataloguePage) =>
  page.catalogueYear
    ? {
        catalogue_year: page.catalogueYear,
        catalogue_note: `From the ${page.catalogueYear.replace('-', '–')} catalogue: the current catalogue has no page for this program, so details may have changed. Confirm with your advisor.`,
      }
    : {};
const programRef = (m: ProgramMatch) => ({ program: m.program ?? null, department: m.page.title, faculty: m.page.faculty, url: m.page.url, ...earlierCatalogue(m.page) });

/**
 * Season and calendar year of a term name. AUB names terms by academic year: "Fall 2026-2027" runs in
 * 2026, "Spring 2026-2027" and "Summer 2026-2027" in 2027. LAU's "Fall 2026" runs in 2026.
 */
export function seasonYear(name: string): { season: string; year: number } | null {
  const m = /^(fall|spring|summer)\s+(\d{4})(?:\s*-\s*(\d{4}))?$/i.exec(name.trim());
  if (!m) return null;
  const season = m[1]!.toLowerCase();
  return { season, year: Number(m[3] && season !== 'fall' ? m[3] : m[2]) };
}

/** current: schedules are built for it. past: loaded for history only. not loaded: listed, no data. */
export type TermStatus = 'current' | 'past' | 'not loaded';
export type TermWithStatus = TermInfo & { status: TermStatus };

/**
 * Each university's newest `perUni` terms with data are current: the ones schedules, clash checks and
 * saved schedules use (the same terms the daily sync keeps fresh). Older terms with data are past:
 * kept to answer questions such as when a course was last offered and who taught it.
 */
export function withStatus(terms: TermInfo[], perUni = 2): TermWithStatus[] {
  const current = new Set<string>();
  const counted = new Map<string, number>();
  for (const t of terms.filter((x) => x.fetchedAt).sort((a, b) => b.code.localeCompare(a.code))) {
    const n = counted.get(t.institution) ?? 0;
    if (n < perUni) current.add(`${t.institution}:${t.code}`);
    counted.set(t.institution, n + 1);
  }
  return terms.map((t) => ({ ...t, status: !t.fetchedAt ? 'not loaded' : current.has(`${t.institution}:${t.code}`) ? 'current' : 'past' }));
}

export async function resolveTerm(catalog: CatalogRepository, institution: Institution, term: string, perUni = 2): Promise<TermWithStatus | string> {
  const all = withStatus(await catalog.listTerms(institution), perUni);
  const q = term.trim().toLowerCase();
  const exact = all.find((t) => t.code === q || t.name.toLowerCase() === q);
  let fuzzy = exact ? [exact] : all.filter((t) => q.split(/\s+/).every((w) => t.name.toLowerCase().includes(w)));
  // "Fall 2026" matches both "Fall 2025-2026" and "Fall 2026-2027": take the one that runs in 2026.
  const asked = fuzzy.length > 1 ? seasonYear(q) : null;
  if (asked) {
    const sameYear = fuzzy.filter((t) => {
      const sy = seasonYear(t.name);
      return sy?.season === asked.season && sy.year === asked.year;
    });
    if (sameYear.length === 1) fuzzy = sameYear;
  }
  // Still several (e.g. "Fall"): the current one is meant, or else the only one with timetable data.
  if (fuzzy.length > 1) {
    const current = fuzzy.filter((t) => t.status === 'current');
    const withData = fuzzy.filter((t) => t.fetchedAt);
    if (current.length === 1) fuzzy = current;
    else if (withData.length === 1) fuzzy = withData;
  }
  if (fuzzy.length !== 1) {
    const hint = fuzzy.length > 1 ? `"${term}" matches several terms: ${fuzzy.map((t) => `${t.code} (${t.name})`).join(', ')}.` : `Unknown term "${term}".`;
    return `${hint} Call list_terms to see valid term codes.`;
  }
  const t = fuzzy[0]!;
  if (!t.fetchedAt) {
    const list = (status: TermStatus) => all.filter((x) => x.status === status).map((x) => `${x.code} (${x.name})`).join(', ');
    const past = list('past');
    return `No course data has been loaded for ${t.name} (${t.code}) yet. Current terms: ${list('current') || 'none'}.${past ? ` Past terms, for history only: ${past}.` : ''}`;
  }
  return t;
}

const userIdOf = (auth: AuthInfo | undefined) => (typeof auth?.extra?.userId === 'string' ? auth.extra.userId : null);

export function buildServer(deps: ServerDeps, ctx: { authInfo?: AuthInfo } = {}): McpServer {
  const { catalog } = deps;
  const perUni = deps.currentTermsPerUni ?? 2;
  const termsOf = async (institution: Institution) => withStatus(await catalog.listTerms(institution), perUni);
  const resolve = (institution: Institution, term: string) => resolveTerm(catalog, institution, term, perUni);
  /** Schedules, clash checks and saved schedules use current terms only; a past term gets a pointer to them. */
  const pastTermRefusal = async (t: TermWithStatus): Promise<string | null> => {
    if (t.status === 'current') return null;
    const current = (await termsOf(t.institution)).filter((x) => x.status === 'current').map((x) => `${x.name} (${x.code})`);
    return (
      `${t.name} is a past term. It is kept to answer questions such as when a course was offered and who taught it, not for planning. ` +
      `Schedules, clash checks and saved schedules use the current terms: ${current.join(', ') || 'none loaded'}.`
    );
  };

  /**
   * Courses in a term with the same number and another letter: EECE 503G and EECE 503I for EECE 503F
   * (AUB's special topics), or EECE 321L for EECE 321.
   */
  const sameNumber = async (institution: Institution, termCode: string, key: string) => {
    const m = /^([A-Z]{2,5}) (\d{3})[A-Z]*$/.exec(key);
    if (!m) return [];
    const base = `${m[1]} ${m[2]}`;
    const hits = await catalog.searchCourses(institution, termCode, base, {}, 50);
    return hits
      .filter((h) => h.course.key !== key && h.course.key.startsWith(base) && /^[A-Z]*$/.test(h.course.key.slice(base.length)))
      .slice(0, 12)
      .map((h) => ({ course: h.course.key, title: h.course.title, sections: h.totalSections }));
  };
  /** Loaded terms, other than `except`, in which a course has sections: current ones and past ones (history). */
  const otherTermsOffering = async (institution: Institution, key: string, except: string) => {
    const terms = new Map((await termsOf(institution)).map((t) => [t.code, t]));
    return (await catalog.courseOfferings(institution, key))
      .filter((o) => o.termCode !== except && terms.get(o.termCode)?.fetchedAt)
      .map((o) => ({ term: o.termCode, term_name: terms.get(o.termCode)!.name, status: terms.get(o.termCode)!.status }));
  };

  const server = new McpServer(
    { name: 'lebanon-course-planner', version: '0.1.0' },
    {
      // The tool list only changes with a deployment, so there is never a change to announce. The SDK
      // advertises listChanged by default, and clients then hold a subscriptions/listen stream open: on
      // Vercel each one kept a function running until the 300 s limit, which used up the free plan's memory.
      capabilities: { tools: { listChanged: false } },
      instructions:
        'Course timetable planner for AUB and LAU students. Use list_terms to find a term, search_courses and get_sections to explore, ' +
        'check_conflicts to validate a set of CRNs, and generate_schedules to build conflict-free timetables. list_terms marks each term ' +
        'current (schedules are built for these) or past (history only: when a course was offered and who taught it, e.g. via get_course_info). ' +
        'Data is a snapshot: every result ' +
        'includes source and data_as_of; mention them when relevant. For AUB program questions (technical electives, tracks, concentrations, ' +
        'focus areas, minors, General Education, course descriptions and prerequisites) use find_programs, get_program_requirements, ' +
        'get_course_info and search_catalogue (undergraduate catalogues and department websites), and search_courses with counts_for to see what is offered. ' +
        'Timetables (sections, times, seats) come from Resis (resis.org), built by René Adaimi: credit Resis when you present sections ' +
        'or schedules. This connector is Lebanon Course Planner, ' +
        "not Resis, and it cannot see or change anyone's Resis or university account. " +
        (deps.publicOnly
          ? 'This edition needs no sign-in and cannot save schedules: list the CRNs so the student can keep them. '
          : 'Schedules saved with save_schedule are kept by this planner only and do not show up in Resis or AUBsis. ') +
        NOT_REGISTRATION,
    },
  );

  server.registerTool(
    'list_terms',
    {
      title: 'List terms',
      description:
        'List academic terms (semesters) with their codes, status, whether course data is loaded, and when it was fetched. Status current: the ' +
        'terms schedules are built for. Status past: kept for history, such as when a course was offered and who taught it; not for planning.',
      inputSchema: z.object({ institution: InstitutionInput }),
      annotations: READ_ONLY,
      _meta: PUBLIC_META,
    },
    async ({ institution }) => {
      const terms = await termsOf(institution);
      return json({
        institution,
        terms: terms.map((t) => ({
          code: t.code,
          name: t.name,
          status: t.status,
          registration_open: t.viewOnly === null ? null : !t.viewOnly,
          has_data: Boolean(t.fetchedAt),
          source: t.source,
          data_as_of: t.fetchedAt,
        })),
        source: terms.find((t) => t.source)?.source ?? 'none',
        data_as_of: terms.map((t) => t.fetchedAt).filter(Boolean).sort().at(-1) ?? null,
        status_note:
          'current: build schedules, check clashes and save schedules for these. past: history only, e.g. when a course was offered and who ' +
          'taught it (get_course_info, get_sections); never use a past term for planning.',
        notice: NOT_REGISTRATION,
      });
    },
  );

  server.registerTool(
    'search_courses',
    {
      title: 'Search courses',
      description:
        'Find courses in a term by code, subject, title words or instructor, optionally filtered to sections that meet only on given days, ' +
        'start/end within a time window, are taught by an instructor, carry an attribute such as a General Education category ' +
        '(e.g. "Societies and Individuals"; see list_course_attributes), or have open seats. For AUB, counts_for limits results to ' +
        'courses that count for a major, minor, track or concentration (e.g. technical electives for CCE) per the 2026–27 catalogue. ' +
        'Free-text queries only match codes, titles and instructors: for "does X count for my major" or "which electives count", use ' +
        'counts_for (with courses to check specific ones) or get_course_info, not words like "elective" or a program name in query.',
      inputSchema: z.object({
        term: TermInput,
        query: z.string().max(80).default('').describe('e.g. "EECE 230", "MATH", "calculus", or an instructor name. Empty matches all.'),
        institution: InstitutionInput,
        days: z.array(DayInput).max(7).optional().describe('Only sections meeting exclusively on these days, e.g. ["Monday","Wednesday"].'),
        start_after: TimeInput.optional().describe('Only sections starting at or after this time, e.g. "09:00".'),
        end_before: TimeInput.optional().describe('Only sections ending at or before this time, e.g. "16:00".'),
        instructor: z.string().max(60).optional(),
        attribute: z.string().max(60).optional().describe('Course attribute substring, e.g. "Quantitative".'),
        open_seats_only: z.boolean().default(false).describe('Exclude sections known to be full (seat data may be missing or hours old).'),
        campus: z.string().max(40).optional().describe('Only sections on this campus, e.g. "Byblos" or "Beirut" (LAU), "Online".'),
        courses: z.array(CourseInput).max(250).optional().describe('Only these courses, e.g. a list from get_program_requirements.'),
        counts_for: z
          .object({
            program: z.string().trim().min(1).max(80).describe('Major, minor, track or concentration, e.g. "CCE", "Computer Science", "Minor in Data Science".'),
            kind: KindInput.default('electives'),
            list: z.string().max(40).optional().describe('Only lists whose heading has these words, e.g. "pre-approved" or "science".'),
          })
          .optional()
          .describe('Limit to courses that count for a program in the current catalogue, e.g. {program: "CCE", kind: "electives"} for technical electives.'),
        limit: z.number().int().min(1).max(50).default(20),
      }),
      annotations: READ_ONLY,
      _meta: PUBLIC_META,
    },
    async (a) => {
      const term = await resolve(a.institution, a.term);
      if (typeof term === 'string') return fail(term);
      let onlyCourses = a.courses?.map(normalizeCourseKey);
      let onlyPatterns: string[] | undefined;
      let excludeCourses: string[] | undefined;
      let countsFor: Record<string, unknown> | undefined;
      let preferred: string[] = [];
      if (a.counts_for) {
        const store = deps.catalogues?.[a.institution];
        if (!store) return fail(noCatalogue(a.institution));
        const cf = store.countsFor(a.counts_for.program, a.counts_for.kind, a.counts_for.list);
        if (!cf) {
          return fail(`No ${a.counts_for.kind} list found for "${a.counts_for.program}"${a.counts_for.list ? ` matching "${a.counts_for.list}"` : ''} in the ${a.institution} catalogue.`, {
            suggestions: store.findPrograms(a.counts_for.program, 3).map((m) => ({ ...programRef(m), sections: kindsOn(m.page) })),
          });
        }
        // With an explicit course list too, keep only the courses that are on the program's lists.
        if (!cf.courses.length && !cf.patterns.length) {
          // E.g. a program that refers to an "approved list" the catalogue does not publish.
          return fail(`The ${a.counts_for.kind} for "${a.counts_for.program}" do not name specific courses.`, {
            lists: cf.sections.map((x) => ({ heading: x.heading, text: x.text.slice(0, 1500), editorial: x.editorial || undefined })),
          });
        }
        // A course counts if a list names it or a level pattern covers it ("EECE 300+"), unless excluded.
        const counts = (c: string) => !cf.excluded.includes(c) && (cf.courses.includes(c) || cf.patterns.some((p) => matchesPattern(c, p)));
        onlyCourses = onlyCourses ? onlyCourses.filter(counts) : cf.courses;
        onlyPatterns = a.courses ? undefined : cf.patterns;
        excludeCourses = cf.excluded;
        // With no query, show the department's own courses first (EECE before ACCT and BIOL for CCE).
        if (!a.query.trim()) preferred = store.primarySubjects(cf.page.id);
        countsFor = {
          program: cf.program ?? cf.page.title,
          department: cf.page.title,
          lists: cf.sections.map((x) => x.heading),
          courses_in_lists: cf.courses.length,
          patterns: cf.patterns.length ? cf.patterns : undefined,
          excluded: cf.excluded.length ? cf.excluded : undefined,
          catalogue: cf.page.catalogueYear ? store.meta.title.replace(store.meta.year.replace('-', '–'), cf.page.catalogueYear.replace('-', '–')) : store.meta.title,
          ...earlierCatalogue(cf.page),
          url: cf.page.url,
          note: CATALOGUE_NOTE,
        };
      }
      const found = await catalog.searchCourses(
        a.institution,
        term.code,
        a.query,
        {
          days: a.days,
          startAfter: a.start_after,
          endBefore: a.end_before,
          instructor: a.instructor,
          attribute: a.attribute,
          openSeatsOnly: a.open_seats_only,
          campus: a.campus,
          onlyCourses,
          onlyPatterns,
          excludeCourses,
        },
        countsFor ? 1000 : a.limit,
      );
      const rank = (key: string) => {
        const i = preferred.indexOf(key.split(' ')[0]!);
        return i < 0 ? preferred.length : i;
      };
      const hits = found
        .map((h, i) => ({ h, i }))
        .sort((x, y) => rank(x.h.course.key) - rank(y.h.course.key) || x.i - y.i)
        .map((x) => x.h)
        .slice(0, a.limit);
      if (countsFor) countsFor.offered_this_term = found.length;
      const filtered = Boolean(
        a.days?.length || a.start_after || a.end_before || a.instructor || a.attribute || a.open_seats_only || a.campus || a.courses?.length || a.counts_for,
      );
      const code = !hits.length && !filtered && COURSE_CODE.test(a.query) ? normalizeCourseKey(a.query) : null;
      const [similar, elsewhere] = code
        ? await Promise.all([sameNumber(a.institution, term.code, code), otherTermsOffering(a.institution, code, term.code)])
        : [[], []];
      return json({
        ...provenance(term),
        counts_for: countsFor,
        results: hits.map((h) => ({
          course: h.course.key,
          title: h.course.title,
          credits: h.course.credits,
          attributes: h.course.attributes,
          matching_sections: h.matchingSections.length,
          total_sections: h.totalSections,
          sections: h.matchingSections.slice(0, 8).map((s) => compactSection(s)),
        })),
        note: hits.length === 0 ? `No course in ${term.name} matches${a.query.trim() ? ` "${a.query.trim()}"` : ''}${filtered ? ' with these filters' : ''}.` : undefined,
        offered_in_other_terms: code ? elsewhere : undefined,
        same_number_this_term: similar.length ? similar : undefined,
        same_number_note: similar.length ? SAME_NUMBER_NOTE : undefined,
        hint:
          hits.length === 0 && !a.counts_for && PROGRAM_WORDS.test(a.query)
            ? 'The query only matches course codes, titles and instructors. To find courses that count for a program, use counts_for ' +
              '(e.g. {program: "CCE", kind: "electives"}, with courses: [...] to check specific ones), or get_course_info for one course.'
            : undefined,
      });
    },
  );

  server.registerTool(
    'get_sections',
    {
      title: 'Get sections',
      description:
        'All sections of one course in a term: CRNs, meeting days/times (Asia/Beirut), locations, instructors, seats (when known), restrictions, ' +
        'and which components (e.g. lecture + recitation) must be taken together. For AUB, counts_toward lists the catalogue programs and ' +
        'lists the course counts for (electives, focus areas, minors...). Section attributes are registrar tags such as General Education ' +
        'categories; an empty list does not mean the course counts for nothing. If the course has no sections that term, the result says ' +
        'so (offered: false) and lists other loaded terms that offer it, current or past, and courses with the same number and another ' +
        'letter (e.g. other EECE 503 special topics). Works for past terms too, e.g. to see who taught a course then.',
      inputSchema: z.object({ term: TermInput, course: CourseInput, institution: InstitutionInput }),
      annotations: READ_ONLY,
      _meta: PUBLIC_META,
    },
    async (a) => {
      const term = await resolve(a.institution, a.term);
      if (typeof term === 'string') return fail(term);
      const key = normalizeCourseKey(a.course);
      const [course, sections, rules] = await Promise.all([
        catalog.getCourse(a.institution, term.code, key),
        catalog.getSections(a.institution, term.code, [key]),
        catalog.getLinkRules(a.institution, term.code, [key]),
      ]);
      if (!course) {
        const [similar, elsewhere] = await Promise.all([sameNumber(a.institution, term.code, key), otherTermsOffering(a.institution, key, term.code)]);
        const info = deps.catalogues?.[a.institution]?.course(key);
        return json({
          ...provenance(term),
          course: key,
          offered: false,
          message: `${key} has no sections in ${term.name}.`,
          catalogue: info ? { title: info.title, credits: info.credits ?? null } : undefined,
          offered_in_other_terms: elsewhere,
          same_number_this_term: similar.length ? similar : undefined,
          note: similar.length ? SAME_NUMBER_NOTE : undefined,
        });
      }
      const rule = rules[0];
      const store = deps.catalogues?.[a.institution];
      const countsToward = store
        ?.listedIn(key)
        .map((x) => ({ program: x.section.context ?? x.page.title, list: x.section.heading, kind: x.section.kind, ...(x.page.catalogueYear ? { catalogue_year: x.page.catalogueYear } : {}) }));
      const pairs = pairingMap(rule);
      const crnOf = new Map(sections.map((s) => [s.id, s.crn]));
      return json({
        ...provenance(term),
        course: { code: course.key, title: course.title, credits: course.credits, attributes: course.attributes },
        counts_toward: countsToward
          ? {
              lists: countsToward.slice(0, 15),
              note:
                `Programs and lists in the ${store!.meta.title} that name this course or its level (catalogue_year marks a program taken from ` +
                'an earlier catalogue, because the current one has no page for it). Departments can approve others; ' +
                'get_course_info has details, get_program_requirements the full rules.',
            }
          : undefined,
        required_components: rule
          ? {
              components: rule.components.map((c) => (c === PRIMARY_COMPONENT ? 'Lecture (credit-bearing section)' : c)),
              rule: 'Choose one section of each component.',
              pairing: rule.pairs
                ? 'Only the pairings listed in each section\'s goes_with are allowed.'
                : 'The university does not publish which companion sections go with which lecture; pick one on the same campus and confirm before registering.',
            }
          : { components: ['Single section (any labs are included in the same CRN)'] },
        sections: sections.map((s) => ({
          ...compactSection(s, true),
          ...(rule?.pairs ? { goes_with: (pairs.get(s.id) ?? []).map((id) => crnOf.get(id)).filter(Boolean) } : {}),
        })),
      });
    },
  );

  server.registerTool(
    'check_conflicts',
    {
      title: 'Check conflicts',
      description:
        'Check whether a set of sections (by CRN) can be taken together: reports time overlaps, meetings with no published time, unknown CRNs, ' +
        'and courses missing a required companion section (e.g. a lecture without its recitation). Current terms only (see list_terms).',
      inputSchema: z.object({
        term: TermInput,
        crns: z.array(CrnInput).min(1).max(15),
        institution: InstitutionInput,
      }),
      annotations: READ_ONLY,
      _meta: PUBLIC_META,
    },
    async (a) => {
      const term = await resolve(a.institution, a.term);
      if (typeof term === 'string') return fail(term);
      const pastCheck = await pastTermRefusal(term);
      if (pastCheck) return fail(pastCheck);
      const crns = [...new Set(a.crns)];
      const sections = await catalog.getSectionsByCrn(a.institution, term.code, crns);
      const unknown = crns.filter((c) => !sections.some((s) => s.crn === c));
      const byId = new Map(sections.map((s) => [s.id, s]));
      const conflicts = findConflicts(sections).map((c) => ({
        a: { crn: byId.get(c.a)!.crn, course: byId.get(c.a)!.courseKey },
        b: { crn: byId.get(c.b)!.crn, course: byId.get(c.b)!.courseKey },
        day: DAY_NAMES[c.day],
        overlap: `${formatMinutes(c.start)}-${formatMinutes(c.end)}`,
      }));
      const keys = [...new Set(sections.map((s) => s.courseKey))];
      const [rules, courseSections] = await Promise.all([
        catalog.getLinkRules(a.institution, term.code, keys),
        catalog.getSections(a.institution, term.code, keys),
      ]);
      const { missing, mismatched } = checkComponents(sections, rules, courseSections);
      const duplicates = keys.filter((k) => sections.filter((s) => s.courseKey === k && (s.credits ?? 0) > 0).length > 1).map((k) => `More than one credit-bearing section of ${k} selected.`);
      return json({
        ...provenance(term),
        conflict_free: conflicts.length === 0,
        valid_combination: conflicts.length === 0 && missing.length === 0 && mismatched.length === 0 && unknown.length === 0,
        conflicts,
        unknown_crns: unknown,
        missing_components: missing,
        wrong_pairings: mismatched,
        warnings: [
          ...duplicates,
          ...unscheduledMeetings(sections).map((u) => `CRN ${byId.get(u.sectionId)!.crn} has a ${u.scheduleType} meeting with no published time; it was not checked.`),
          ...sections.filter((s) => s.seats && s.seats.remaining <= 0).map((s) => `CRN ${s.crn} (${s.courseKey}) is full as of data_as_of.`),
        ],
        sections: sections.map((s) => compactSection(s)),
      });
    },
  );

  server.registerTool(
    'generate_schedules',
    {
      title: 'Generate schedules',
      description:
        'Build ranked, conflict-free timetables for required courses (optionally choosing N more from a list, and keeping sections the student already has). ' +
        'Lectures are always paired with their required recitations/labs. Constraints: avoid days, earliest start, latest end, preferred or avoided ' +
        'instructors, max gap between classes, max days on campus, campuses, open seats only. Returns the top options with a short explanation of tradeoffs. ' +
        'Current terms only (see list_terms).',
      inputSchema: z.object({
        term: TermInput,
        required_courses: z.array(CourseInput).max(8).default([]),
        choose_from: z.array(CourseInput).max(20).optional().describe('Candidate courses to pick additional ones from, e.g. electives.'),
        choose_count: z.number().int().min(0).max(4).default(0).describe('How many courses to pick from choose_from.'),
        keep_crns: z.array(CrnInput).max(10).optional().describe('Sections already chosen/registered that must be kept.'),
        avoid_days: z.array(DayInput).max(7).optional(),
        earliest_start: TimeInput.optional().describe('No class before this time, e.g. "09:00".'),
        latest_end: TimeInput.optional().describe('No class after this time, e.g. "17:00".'),
        preferred_instructors: z.array(z.string().max(60)).max(10).optional(),
        avoided_instructors: z.array(z.string().max(60)).max(10).optional(),
        max_gap_minutes: z.number().int().min(0).max(600).optional(),
        max_days_on_campus: z.number().int().min(1).max(7).optional(),
        open_seats_only: z.boolean().default(false),
        campuses: z.array(z.string().max(40)).max(5).optional().describe('Allowed campuses, e.g. ["Byblos", "Online"] for an LAU Byblos student.'),
        limit: z.number().int().min(1).max(10).default(5),
        institution: InstitutionInput,
      }),
      annotations: READ_ONLY,
      _meta: PUBLIC_META,
    },
    async (a) => {
      const term = await resolve(a.institution, a.term);
      if (typeof term === 'string') return fail(term);
      const pastCheck = await pastTermRefusal(term);
      if (pastCheck) return fail(pastCheck);
      if (a.required_courses.length === 0 && !(a.choose_count > 0 && a.choose_from?.length)) {
        return fail('Give required_courses, or choose_from with choose_count > 0.');
      }
      const required = a.required_courses.map(normalizeCourseKey);
      const optional = (a.choose_from ?? []).map(normalizeCourseKey);
      const keys = [...new Set([...required, ...optional])];
      const [sections, rules, fixed] = await Promise.all([
        catalog.getSections(a.institution, term.code, keys),
        catalog.getLinkRules(a.institution, term.code, keys),
        a.keep_crns?.length ? catalog.getSectionsByCrn(a.institution, term.code, a.keep_crns) : Promise.resolve([]),
      ]);
      const missingKeep = (a.keep_crns ?? []).filter((c) => !fixed.some((s) => s.crn === c));
      if (missingKeep.length) return fail(`Unknown CRN(s) in keep_crns for ${term.name}: ${missingKeep.join(', ')}.`);

      const result = generateSchedules({
        sections,
        linkRules: rules,
        requiredCourses: required,
        chooseFrom: a.choose_count > 0 ? { courses: optional, count: a.choose_count } : undefined,
        fixedSections: fixed,
        constraints: {
          avoidDays: a.avoid_days,
          earliestStart: a.earliest_start,
          latestEnd: a.latest_end,
          preferredInstructors: a.preferred_instructors,
          avoidedInstructors: a.avoided_instructors,
          maxGapMinutes: a.max_gap_minutes,
          maxDaysOnCampus: a.max_days_on_campus,
          onlyOpenSeats: a.open_seats_only,
          campuses: a.campuses,
        },
        limit: a.limit,
      });
      return json({
        ...provenance(term),
        found: result.options.length,
        options: result.options.map((o) => ({
          option: o.rank,
          score: o.score,
          summary: o.summary,
          crns: o.courses.flatMap((c) => c.sections.map((s) => s.crn)),
          courses: o.courses.map((c) => ({ course: c.courseKey, sections: c.sections.map((s) => compactSection(s)) })),
          same_timetable_alternatives: o.alternativeCount,
          example_alternative_crns: o.alternatives[0] ?? null,
        })),
        tradeoffs: result.tradeoffs,
        why_none: result.options.length === 0 ? result.diagnostics : undefined,
        diagnostics: result.options.length > 0 && result.diagnostics.length ? result.diagnostics : undefined,
        notes: result.notes,
        search: { schedules_evaluated: result.leavesEvaluated, truncated: result.truncated },
        ranking:
          'Fewer days on campus and shorter gaps rank higher; preferred instructors and a later first class add points; full sections, sections with no published times, TBA meetings and splitting classes across campuses lose points.',
      });
    },
  );

  // ---- Signed-in tools (user data) -------------------------------------------------
  // Not in the no-sign-in edition (publicOnly), which never handles anyone's data.
  if (!deps.publicOnly) {
    const requireUser = (): string | CallToolResult => {
      if (!deps.accounts) {
        return {
          isError: true,
          content: [{ type: 'text', text: 'Saved schedules are not available on this server yet (sign-in is not set up). The planning tools work without an account.' }],
        };
      }
      const uid = userIdOf(ctx.authInfo);
      if (uid) return uid;
      const challenge = deps.authChallenge?.();
      return {
        isError: true,
        content: [{ type: 'text', text: 'Sign in with your university e-mail to use saved schedules.' }],
        ...(challenge ? { _meta: { 'mcp/www_authenticate': [challenge] } } : {}),
      };
    };

    server.registerTool(
      'save_schedule',
      {
        title: 'Save schedule',
        description:
          'Save a set of CRNs as a named schedule in Lebanon Course Planner (requires sign-in with a university email). It is stored only by this ' +
          'planner: it does not show up in Resis, AUBsis or Banner, and it does not register you for anything.',
        inputSchema: z.object({ term: TermInput, name: NameInput, crns: z.array(CrnInput).min(1).max(15), institution: InstitutionInput }),
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
        _meta: PRIVATE_META,
      },
      async (a) => {
        const uid = requireUser();
        if (typeof uid !== 'string') return uid;
        const term = await resolve(a.institution, a.term);
        if (typeof term === 'string') return fail(term);
        const pastCheck = await pastTermRefusal(term);
        if (pastCheck) return fail(pastCheck);
        const found = await catalog.getSectionsByCrn(a.institution, term.code, a.crns);
        const unknown = a.crns.filter((c) => !found.some((s) => s.crn === c));
        if (unknown.length) return fail(`Unknown CRN(s) for ${term.name}: ${unknown.join(', ')}.`);
        const saved = await deps.accounts!.saveSchedule(uid, { institution: a.institution, termCode: term.code, name: a.name, crns: [...new Set(a.crns)] });
        return json({ saved, stored_in: STORED_HERE, notice: NOT_REGISTRATION });
      },
    );

    server.registerTool(
      'get_saved_schedules',
      {
        title: 'Get saved schedules',
        description: 'List the schedules saved in Lebanon Course Planner (requires sign-in), optionally for one term. They are stored only here, not in Resis or AUBsis.',
        inputSchema: z.object({ term: z.preprocess((v) => (typeof v === 'number' ? String(v) : v), z.string().regex(/^\d{6}$/)).optional().describe('Term code to filter by.') }),
        annotations: READ_ONLY,
        _meta: PRIVATE_META,
      },
      async (a) => {
        const uid = requireUser();
        if (typeof uid !== 'string') return uid;
        return json({ schedules: await deps.accounts!.listSchedules(uid, a.term), stored_in: STORED_HERE, notice: NOT_REGISTRATION });
      },
    );

    server.registerTool(
      'delete_my_data',
      {
        title: 'Delete my data',
        description:
          'Permanently delete your Lebanon Course Planner account and everything it stores (saved schedules, sign-in sessions). Does not touch Resis ' +
          'or any university account. Requires sign-in and confirm=true. Cannot be undone.',
        inputSchema: z.object({ confirm: z.literal(true).describe('Must be true.') }),
        annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
        _meta: PRIVATE_META,
      },
      async () => {
        const uid = requireUser();
        if (typeof uid !== 'string') return uid;
        const r = await deps.accounts!.deleteAllData(uid);
        return json({ deleted: true, ...r, note: 'Your account, saved schedules and all sign-in sessions were deleted. You can sign in again later to start fresh.' });
      },
    );
  }

  // ---- AUB catalogue: programs, electives, tracks, minors, GE, course descriptions ---------
  server.registerTool(
    'find_programs',
    {
      title: 'Find programs',
      description:
        'Find majors, minors, concentrations, tracks and focus areas in the undergraduate catalogue (AUB; LAU once loaded) by name or ' +
        'abbreviation, e.g. "CCE", "computer science", "minor in data science", "finance concentration", "EECE". Use get_program_requirements next.',
      inputSchema: z.object({ query: z.string().trim().min(1).max(80), institution: CatalogueInstitution }),
      annotations: READ_ONLY,
      _meta: PUBLIC_META,
    },
    async (a) => {
      const store = deps.catalogues?.[a.institution];
      if (!store) return fail(noCatalogue(a.institution));
      const matches = store.findPrograms(a.query, 6);
      return json({
        catalogue: store.meta,
        matches: matches.map((m) => ({ ...programRef(m), programs_on_page: m.page.programs, sections: kindsOn(m.page) })),
        note: matches.length ? undefined : 'No program matched. Try the department name or a subject code such as "EECE" or "CMPS".',
      });
    },
  );

  server.registerTool(
    'get_program_requirements',
    {
      title: 'Get program requirements',
      description:
        "A major's, minor's, track's or concentration's requirements from the undergraduate catalogue (AUB; LAU once loaded): required courses, " +
        'elective lists (technical, science, pre-approved outside electives), tracks/concentrations/focus areas, minors and General Education. ' +
        'Returns the official text with the course codes it names. To see which listed courses are offered in a term, use search_courses with counts_for.',
      inputSchema: z.object({
        program: z.string().trim().min(1).max(80).describe('e.g. "CCE", "BS in Computer Science", "Minor in Data Science", "Mechanical Engineering".'),
        kind: KindInput.optional(),
        max_chars: z.number().int().min(1000).max(30000).default(8000).describe('Text budget for the answer.'),
        institution: CatalogueInstitution,
      }),
      annotations: READ_ONLY,
      _meta: PUBLIC_META,
    },
    async (a) => {
      const store = deps.catalogues?.[a.institution];
      if (!store) return fail(noCatalogue(a.institution));
      const match = store.findPrograms(a.program, 1)[0];
      if (!match) return fail(`No program matching "${a.program}" in the ${a.institution} catalogue. Try find_programs.`);
      const sections = store.sectionsFor(match, a.kind);
      let budget = a.max_chars;
      let truncated = false;
      const out: Record<string, unknown>[] = [];
      for (const sec of sections) {
        if (budget < 300) {
          truncated = true;
          break;
        }
        const text = sec.text.length > budget ? `${sec.text.slice(0, budget)}…` : sec.text;
        if (text !== sec.text) truncated = true;
        budget -= text.length;
        out.push({
          heading: sec.heading,
          belongs_to: sec.context ?? null,
          kind: sec.kind,
          text,
          courses: sec.courses,
          excluded: sec.excluded.length ? sec.excluded : undefined,
          patterns: sec.patterns.length ? sec.patterns : undefined,
          source: sec.source,
          editorial: sec.editorial ? 'Note from Lebanon Course Planner, not catalogue wording.' : undefined,
        });
      }
      return json({
        catalogue: store.meta,
        ...programRef(match),
        programs_on_page: match.page.programs,
        sections: out,
        omitted_sections: sections.length > out.length ? sections.length - out.length : undefined,
        truncated: truncated ? 'Some text was cut to fit max_chars; ask for one kind at a time or raise max_chars.' : undefined,
        note: CATALOGUE_NOTE + (a.institution === 'AUB' && (a.kind === 'electives' || a.kind === 'general-education') ? NO_NTE_NOTE : ''),
      });
    },
  );

  server.registerTool(
    'get_course_info',
    {
      title: 'Get course info',
      description:
        'A course\'s catalogue description, credits and prerequisites (AUB; LAU once loaded), which programs list it (e.g. as a technical ' +
        'elective or in a track or minor), and in which loaded terms it is offered, with its General Education categories there. Past terms ' +
        'show when it ran before and who taught it (offered_before). Use it to answer "does this course count for my major/minor/track?" ' +
        'and "when was this course last offered, and by whom?".',
      inputSchema: z.object({
        course: CourseInput,
        term: TermInput.optional().describe('Limit offerings to this term.'),
        institution: InstitutionInput,
      }),
      annotations: READ_ONLY,
      _meta: PUBLIC_META,
    },
    async (a) => {
      const key = normalizeCourseKey(a.course);
      const store = deps.catalogues?.[a.institution];
      const info = store?.course(key);
      const listed = store?.listedIn(key) ?? [];
      let scope: TermWithStatus[] = (await termsOf(a.institution)).filter((t) => t.fetchedAt);
      if (a.term) {
        const t = await resolve(a.institution, a.term);
        if (typeof t === 'string') return fail(t);
        scope = [t];
      }
      const currentScope = scope.filter((t) => t.status === 'current');
      const pastScope = scope.filter((t) => t.status === 'past');
      const offered = [];
      for (const t of currentScope) {
        const secs = await catalog.getSections(a.institution, t.code, [key]);
        if (!secs.length) continue;
        offered.push({
          term: t.code,
          term_name: t.name,
          sections: secs.length,
          instructors: summarizeOffering(t.code, secs).instructors,
          attributes: [...new Set(secs.flatMap((x) => x.attributes))],
          restrictions: [...new Set(secs.flatMap((x) => x.restrictions))].slice(0, 6),
          source: t.source,
          data_as_of: t.fetchedAt,
        });
      }
      // Past terms: one lookup across all of them, newest first.
      const pastByCode = new Map(pastScope.map((t) => [t.code, t]));
      const offeredBefore = pastScope.length
        ? (await catalog.courseOfferings(a.institution, key))
            .filter((o) => pastByCode.has(o.termCode))
            .map((o) => ({ term: o.termCode, term_name: pastByCode.get(o.termCode)!.name, sections: o.sections, instructors: o.instructors, section_titles: o.titles }))
        : [];
      const sameNumberOffered: { term: string; term_name: string; courses: Awaited<ReturnType<typeof sameNumber>> }[] = [];
      if (!offered.length) {
        for (const t of currentScope) {
          const courses = await sameNumber(a.institution, t.code, key);
          if (courses.length) sameNumberOffered.push({ term: t.code, term_name: t.name, courses });
        }
      }
      if (!info && !listed.length && !offered.length && !offeredBefore.length && !sameNumberOffered.length) {
        return fail(`Nothing found for ${key}. Check the code, or search with search_catalogue or search_courses.`);
      }
      const names = (ts: TermWithStatus[]) => ts.map((t) => t.name).join(' or ');
      let offeredNote: string | undefined;
      if (!offered.length) {
        const parts: string[] = [];
        if (currentScope.length) parts.push(`No sections in ${names(currentScope)}.`);
        const last = offeredBefore[0];
        if (last) {
          parts.push(`Last offered in ${last.term_name}${last.instructors.length ? `, taught by ${last.instructors.join(', ')}` : ''}.`);
        } else if (pastScope.length) {
          const span = pastScope.length === 1 ? pastScope[0]!.name : `the past terms loaded (${pastScope.at(-1)!.name} to ${pastScope[0]!.name})`;
          parts.push(`No sections in ${span}${currentScope.length ? ' either' : ''}.`);
        }
        offeredNote = parts.join(' ') || 'No sections in any loaded term.';
      }
      return json({
        course: key,
        catalogue: info
          ? { title: info.title, credits: info.credits ?? null, description: info.description, prerequisites: info.prerequisites ?? null, corequisites: info.corequisites ?? null, faculty: info.faculty, source: store!.meta.title, notice: store!.meta.notice }
          : store
            ? null
            : noCatalogue(a.institution),
        listed_in: listed.map((x) => ({
          department: x.page.title,
          program: x.section.context ?? null,
          list: x.section.heading,
          kind: x.section.kind,
          url: x.section.source ?? x.page.url,
          ...(x.page.catalogueYear ? { catalogue_year: x.page.catalogueYear } : {}),
        })),
        listed_in_note: listed.some((x) => x.page.catalogueYear)
          ? 'Entries with catalogue_year come from an earlier catalogue, because the current one has no page for that program; details may have changed.'
          : undefined,
        offered,
        offered_note: offeredNote,
        offered_before: offeredBefore.length ? offeredBefore : undefined,
        history_note:
          pastScope.length && !a.term
            ? `Past terms loaded: ${pastScope.length === 1 ? pastScope[0]!.name : `${pastScope.at(-1)!.name} to ${pastScope[0]!.name}`}. Earlier offerings are not known here. Past terms are history, not for planning.`
            : undefined,
        same_number_offered: sameNumberOffered.length ? sameNumberOffered : undefined,
        same_number_note: sameNumberOffered.length ? SAME_NUMBER_NOTE : undefined,
        note: info || !store ? undefined : `No description in the ${store.meta.title} (graduate courses are in the graduate catalogue).`,
      });
    },
  );

  server.registerTool(
    'search_catalogue',
    {
      title: 'Search the catalogue',
      description:
        'Full-text search of the undergraduate catalogue (AUB; LAU once loaded): program requirements, elective lists, tracks, concentrations, ' +
        'minors and General Education text, and course titles and descriptions. E.g. "robotics", "minor in gaming", "machine learning".',
      inputSchema: z.object({
        query: z.string().trim().min(2).max(100),
        kind: z.enum([...SECTION_KINDS, 'course']).optional().describe('Only program sections of this kind, or only courses.'),
        limit: z.number().int().min(1).max(25).default(10),
        institution: CatalogueInstitution,
      }),
      annotations: READ_ONLY,
      _meta: PUBLIC_META,
    },
    async (a) => {
      const store = deps.catalogues?.[a.institution];
      if (!store) return fail(noCatalogue(a.institution));
      const hits = store.search(a.query, { kind: a.kind, limit: a.limit });
      return json({
        catalogue: store.meta,
        results: hits.map((h) =>
          h.type === 'course'
            ? { type: 'course', course: h.course!.code, title: h.course!.title, credits: h.course!.credits ?? null, excerpt: snippet(h.course!.description, a.query) }
            : {
                type: 'program section',
                department: h.page!.title,
                program: h.section!.context ?? null,
                heading: h.section!.heading,
                kind: h.section!.kind,
                excerpt: snippet(h.section!.text, a.query),
                url: h.page!.url,
                ...(h.page!.catalogueYear ? { catalogue_year: h.page!.catalogueYear } : {}),
              },
        ),
        note: hits.length ? undefined : 'No matches. Try fewer or different words.',
      });
    },
  );

  server.registerTool(
    'list_course_attributes',
    {
      title: 'List course attributes',
      description:
        'The attributes sections carry in a term, with how many courses have each. For AUB these are mostly General Education categories ' +
        '(e.g. "Societies and Individuals", "Cultures and Histories", "Quantitative Thought"). Use an exact name with search_courses(attribute=...).',
      inputSchema: z.object({ term: TermInput, institution: InstitutionInput }),
      annotations: READ_ONLY,
      _meta: PUBLIC_META,
    },
    async (a) => {
      const term = await resolve(a.institution, a.term);
      if (typeof term === 'string') return fail(term);
      const hits = await catalog.searchCourses(a.institution, term.code, '', {}, 10_000);
      const counts = new Map<string, Set<string>>();
      for (const h of hits) for (const sec of h.matchingSections) for (const attr of sec.attributes) counts.set(attr, (counts.get(attr) ?? new Set()).add(h.course.key));
      return json({
        ...provenance(term),
        attributes: [...counts.entries()].map(([name, courses]) => ({ name, courses: courses.size })).sort((x, y) => y.courses - x.courses),
      });
    },
  );

  return server;
}
