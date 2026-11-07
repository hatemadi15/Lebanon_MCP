/**
 * Lists from department websites (scripts/catalogue/crawl-aub-depts.ts) filed under the catalogue
 * program they belong to: approved science or technical electives, minors, tracks, focus areas.
 * The catalogue stays the authority for degree requirements; department lists are only added where
 * they name courses the catalogue's sections for that program do not already list.
 */
import { extractCourseRefs } from './codes.js';
import { classifySection } from './html.js';
import { CatalogueStore, coreName } from './store.js';
import type { CataloguePage, CatalogueSection, SectionKind } from './types.js';

/** AUB faculties whose department sites are read. */
export const AUB_FACULTIES = ['msfea', 'fas', 'osb', 'fafs', 'fhs', 'hson'];
/** Page names and document names worth reading: lists of courses a program accepts. */
export const TOPIC = /elective|minor|concentration|track|focus|emphasis/i;
/** Documents that are not course lists (rules, forms, plans, reports) even if they mention a topic word. */
export const NOT_A_LIST =
  /\bplans?(?![a-z])|flow.?chart|progression|checklist|regulation|attendance|\bgrades?(?![a-z])|graduation|probation|readmission|\bforms?(?![a-z])|petition|schedule|calendar|handbook|syllabus|syllabi|thesis|seminar|brochure|newsletter|report|abet|assessment|annual|outcomes?|objectives?|prerequisite|distribution|poster|flyer|application|guideline|minutes|agenda|polic(?:y|ies)|procedure|tenure|promotion/i;
/** Department and program sites that are not about undergraduate programs: news, centres, units... */
const NOT_ACADEMIC =
  /^(?:news|events?|research\w*|institute|creates|online|executiveeducation|alumni|about|impact|125|bootcamp|facultyresources|rich|idpp|prgr|careers?|giving|media|publications|library|admissions?|writing_center)$|(?:^|[-_])(?:center|centre|research|institute|unit|lab|labs|chair|initiative|office|conference)(?:$|[-_])/i;
/** Graduate program sites: "MECH-ME" and "CHEN-ME-MS" below a department, "MSBA" or "OMBA" directly under a faculty. */
const GRADUATE = /(?:^|[-_])(?:ME|MS|MA|MSc|MEng|MEM|MBA|EMBA|OMBA|MSBA|MHRM|MFE|MSF|PhD|MPH|MHM|MSN|DNP|MD|MPP|MUD|MUPP|MSLD|MFA|Diploma)(?:$|[-_])/i;
const GRADUATE_TOP = /^(?:MBA|EMBA|OMBA|MSBA|MHRM|MFE|MSF|MPH|MHM|MSN|PhD)$/i;
/** Titles of graduate programs and their documents ("Online Graduate Diploma", "Electives MSC", "... courses GR"). */
export const GRADUATE_TITLE = /\bgraduate\b|\bmasters?\b|\bph\.?\s?d\b|\bdiploma\b|\bm\.?sc?\b|\bmba\b|\bmeng\b|\bgr\b/i;

/** A site-relative path on www.aub.edu.lb (either host name), or null for anything else. */
export function aubPath(href: string, base: string): string | null {
  try {
    const u = new URL(href.trim(), base);
    if (!/^(?:www\.)?aub\.edu\.lb$/i.test(u.hostname) || !/^https?:$/.test(u.protocol)) return null;
    return decodeURIComponent(u.pathname);
  } catch {
    return null;
  }
}

/**
 * The site a page belongs to ("/msfea/cpe/CHEN-BS-BE" for its Pages/default.aspx), if it is a
 * faculty, department or undergraduate program site we read.
 */
export function siteOf(path: string, faculties: readonly string[] = AUB_FACULTIES): { web: string; faculty: string; depth: number; page: string } | null {
  const m = /^\/([a-z]+)((?:\/[^/]+){0,2})\/Pages\/([^/]+\.aspx)$/i.exec(path);
  if (!m || !faculties.includes(m[1]!.toLowerCase())) return null;
  const segments = m[2]!.split('/').filter(Boolean);
  if (segments.some((s) => NOT_ACADEMIC.test(s))) return null;
  if (segments.length === 2 && GRADUATE.test(segments[1]!)) return null;
  if (segments.length === 1 && GRADUATE_TOP.test(segments[0]!)) return null;
  return { web: `/${m[1]}${m[2]}`, faculty: m[1]!.toLowerCase(), depth: segments.length, page: m[3]! };
}

/** "Approved-Science-Electives-List.pdf" -> "Approved Science Electives List". */
export function titleFromFileName(name: string): string {
  return name
    .replace(/\.[a-z0-9]+$/i, '')
    .replace(/%20/g, ' ')
    .replace(/[-_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Text of a list PDF (pdftotext -layout), lines as on the page; column gaps become " | ". Letterhead dropped. */
export function documentText(layoutText: string): string {
  return layoutText
    .replace(/\f/g, '\n')
    .split('\n')
    .map((l) => l.replace(/[\u00a0\u200b]/g, ' ').trimEnd())
    .filter((l) => !/P\.?\s?O\.? Box|^\s*T \+961|^\s*(?:www\.)?aub\.edu\.lb\/?\S*\s*$|^\s*American University of Beirut\s*$|@aub\.edu\.lb/i.test(l))
    .map((l) => l.trim().replace(/\s{3,}/g, ' | '))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export interface DepartmentItem {
  id: string;
  /** SharePoint site, e.g. "/msfea/cpe/CHEN-BS-BE". */
  web: string;
  /** Title of the site's home page, e.g. "Bachelor's Degrees in Chemical Engineering (BS, BE)". */
  siteTitle: string;
  /** Title of the page the item is on or linked from, e.g. "Minor in Applied Energy". */
  page?: string;
  kind: 'document' | 'list-item' | 'page';
  title: string;
  url: string;
  modified?: string;
  text: string;
}

export interface DepartmentResult {
  /** `program` is set for a minor or track the catalogue page does not list: it becomes one of the page's programs. */
  added: { page: string; section: CatalogueSection; program?: string }[];
  skipped: { item: string; reason: string }[];
}

const IS_DEGREE = /^(?:bachelor|ba|bs|be|bsc|barch|bba|bsn)\b|\bmajor\s*:/i;
const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/** "Bachelor's Degrees in Chemical Engineering (BS, BE)" -> "Chemical Engineering". */
export function siteSubject(siteTitle: string): string {
  return coreName(siteTitle.replace(/[‘’']s\b/g, '').replace(/\bdegrees?\b/gi, ''))
    .replace(/^.*?\bdepartment of\s+/i, '')
    .trim();
}

/** The words a list's heading uses for what it lists: "Approved Science Electives List" -> "science elective". */
function topicPhrase(heading: string): string | null {
  const m = /\b([a-z]+)\s+electives?\b/i.exec(heading);
  if (m && !/^(?:approved|pre|list|of|the|and|outside)$/i.test(m[1]!)) return `${m[1]!.toLowerCase()} elective`;
  return /\belectives?\b/i.test(heading) ? 'elective' : null;
}

/** Share of courses two lists have in common (Jaccard). */
function overlap(a: string[], b: string[]): number {
  const union = new Set([...a, ...b]);
  return union.size ? a.filter((c) => b.includes(c)).length / union.size : 0;
}

/** Pages first (the department's current wording), then lists, then documents; newest first within each. */
const KIND_ORDER = { page: 0, 'list-item': 1, document: 2 } as const;
const isNamed = (k: SectionKind | null) => k === 'minor' || k === 'track';
const clean = (s: string) => s.replace(/[​]/g, '').replace(/\s+/g, ' ').trim();
/** Headings that say nothing about which program a list is for. */
const GENERIC = /^(?:minors?|tracks?|concentrations?|electives?|courses|lists?|core courses|elective courses|required courses)$/i;
/** Words that do not tell two program names apart ("Minor in X" = "X Minor"; "Track in X" = "Concentration in X"). */
const NAME_NOISE = new Set(['minor', 'minors', 'track', 'tracks', 'concentration', 'concentrations', 'emphasis', 'focus', 'area', 'program', 'in', 'and', 'of', 'the', 'for', 'a', 'an']);
const nameWords = (s: string) =>
  new Set(
    norm(s.replace(/\(.*?\)/g, ' '))
      .split(' ')
      .filter((w) => w && !NAME_NOISE.has(w) && !/^\d+$/.test(w)),
  );
/**
 * Same program name, give or take word order, words like "minor in", and words of the department's
 * own name: "Minor in Aquatic and Environmental Sciences" = "Minor in Environmental and aquatic
 * sciences"; on the "Department of English" page, "Minor in Literature" = "Minor in English Literature".
 */
export function sameProgramName(a: string, b: string, departmentTitle = ''): boolean {
  const x = nameWords(a);
  const y = nameWords(b);
  const dept = new Set(norm(departmentTitle).split(' '));
  const extra = [...[...x].filter((w) => !y.has(w)), ...[...y].filter((w) => !x.has(w))];
  return [...x].some((w) => y.has(w)) && extra.every((w) => dept.has(w));
}

export function departmentSections(pages: CataloguePage[], items: DepartmentItem[], knownSubjects?: ReadonlySet<string>): DepartmentResult {
  const store = new CatalogueStore({ institution: 'AUB', year: '', title: '', url: '', fetchedAt: '', notice: '', pages, courses: {} });
  const result: DepartmentResult = { added: [], skipped: [] };
  const sitesByWeb = new Map(items.map((i) => [i.web.toLowerCase(), i.siteTitle]));
  const skip = (item: DepartmentItem, reason: string) => result.skipped.push({ item: item.id, reason });
  const ordered = [...items].sort((a, b) => KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || (b.modified ?? '').localeCompare(a.modified ?? ''));
  for (const item of ordered) {
    const title = clean(item.title);
    const pageTitle = clean(item.page ?? '');
    const faculty = item.web.split('/')[1]?.toUpperCase();
    const graduate = [item.siteTitle, pageTitle, title].find((t) => GRADUATE_TITLE.test(t)) ?? (/\bgraduate (?:students?|programs?|courses?)\b|\bGPHP\b/i.test(item.text.slice(0, 400)) ? 'its text' : undefined);
    if (graduate) {
      skip(item, `graduate program ("${graduate}")`);
      continue;
    }
    if (item.kind === 'document' && NOT_A_LIST.test(title)) {
      skip(item, 'a form, plan or rules document, not a list');
      continue;
    }
    if (item.kind === 'list-item' && /^[A-Z]{2,4}\s?\d{3}/.test(title)) {
      skip(item, 'one course, not a list');
      continue;
    }
    // A list named after a minor or track ("Minor in Theater") keeps its name; a generic one ("Core
    // Courses", "List C") is named after the page it is on ("Minor in Applied Energy: Core Courses").
    const titleKind = classifySection(title);
    const heading = item.kind === 'list-item' && pageTitle && !isNamed(titleKind) && !norm(title).includes(norm(pageTitle)) ? `${pageTitle}: ${title}` : title;
    if (GENERIC.test(heading)) {
      skip(item, `"${heading}" does not say which program it is for`);
      continue;
    }
    // Majors are the catalogue's to describe; department pages about "Major and Minor" are left out.
    const kind = /\bmajors?\b|\bdegree requirements\b/i.test(`${title} ${pageTitle}`)
      ? 'requirements'
      : ([pageTitle, item.siteTitle].map((t) => classifySection(t)).find(isNamed) ?? classifySection(heading) ?? titleKind);
    if (!kind || kind === 'requirements') {
      skip(item, 'not a list of electives, a minor, a track or general education');
      continue;
    }
    const refs = extractCourseRefs(item.text, knownSubjects);
    if (refs.courses.length + refs.patterns.length < 2) {
      skip(item, 'names fewer than two courses');
      continue;
    }
    if (item.kind === 'document' && refs.courses.length > 150) {
      skip(item, `names ${refs.courses.length} courses: a catalogue extract covering many programs, not one list`);
      continue;
    }

    // Candidate programs: the same faculty's only (MSFEA's "Entrepreneurship Track" is not OSB's).
    const find = (q: string, n = 10) => store.findPrograms(q, n).filter((m) => m.page.faculty === faculty && m.score >= 60);
    const parentTitle = sitesByWeb.get(item.web.toLowerCase().split('/').slice(0, -1).join('/'));
    const bySite = [item.siteTitle, siteSubject(item.siteTitle), ...(parentTitle ? [siteSubject(parentTitle)] : [])].map((q) => find(q, 1)[0]).find(Boolean);
    let page: CataloguePage | undefined;
    let context: string | undefined;
    let program: string | undefined;
    if (isNamed(kind)) {
      // The catalogue's minor or track of the same name; failing that, a program of its own on its
      // department's page, so that it is neither lost nor mixed up with a similar one.
      const name = [pageTitle, title].find((n) => n && isNamed(classifySection(n)) && !GENERIC.test(n)) ?? heading.split(':')[0]!;
      const exact = [name, title]
        .flatMap((q) => find(q))
        .flatMap((m) => m.page.programs.filter((p) => !IS_DEGREE.test(p) && sameProgramName(p, name, m.page.title)).map((p) => ({ page: m.page, program: p })))[0];
      if (exact) {
        page = exact.page;
        context = exact.program;
      } else if (bySite && refs.courses.length >= 4) {
        page = bySite.page;
        context = program = name;
      } else if (bySite) {
        skip(item, `"${name}" is not in the catalogue, and ${refs.courses.length} courses are too few to describe it`);
        continue;
      }
    } else if (bySite) {
      page = bySite.page;
      // Of the page's degrees, the ones whose requirements mention this kind of elective.
      const phrase = topicPhrase(heading);
      const degrees = page.programs.filter((p) => IS_DEGREE.test(p));
      const mentioning = phrase
        ? degrees.filter((p) => page!.sections.some((s) => s.context === p && s.kind === 'requirements' && norm(s.text).includes(phrase)))
        : [];
      context = mentioning.length === 1 ? mentioning[0] : mentioning.length > 1 ? undefined : bySite.program && IS_DEGREE.test(bySite.program) ? bySite.program : undefined;
    }
    if (!page) {
      skip(item, `no ${faculty} catalogue program matches "${item.siteTitle}"`);
      continue;
    }
    // Already in the catalogue? Only the same program's own lists count (a minor's courses can all
    // appear in some degree's requirements without the minor being listed).
    const own = (s: CatalogueSection) =>
      !s.editorial && (context ? s.context === context || s.heading === context || (kind === 'electives' && !s.context && s.kind === 'electives') : s.kind === kind);
    const covering = program ? undefined : page.sections.find((s) => own(s) && refs.courses.length > 0 && refs.courses.every((c) => s.courses.includes(c)));
    if (covering) {
      skip(item, `already in the catalogue under "${covering.heading}"`);
      continue;
    }
    const version = result.added.find((a) => a.page === page!.id && a.section.context === context && a.section.kind === kind && overlap(a.section.courses, refs.courses) >= 0.8);
    if (version) {
      skip(item, `an older or duplicate version of "${version.section.heading}"`);
      continue;
    }
    result.added.push({
      page: page.id,
      ...(program ? { program } : {}),
      section: { id: '', heading: `${heading} (department website)`, context, kind, text: item.text, ...refs, source: item.url },
    });
  }
  return result;
}
