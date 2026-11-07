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
  /\bplans?(?![a-z])|flow.?chart|progression|checklist|regulation|attendance|\bgrades?(?![a-z])|graduation|probation|readmission|\bforms?(?![a-z])|petition|schedule|calendar|handbook|syllabus|syllabi|thesis|seminar|brochure|newsletter|report|abet|assessment|annual|outcomes?|objectives?|prerequisite|distribution|poster|flyer|application|guideline|minutes|agenda|policy|procedure/i;
/** Department and program sites that are not about undergraduate programs: news, centres, units... */
const NOT_ACADEMIC =
  /^(?:news|events?|research\w*|institute|creates|online|executiveeducation|alumni|about|impact|125|bootcamp|facultyresources|rich|idpp|prgr|careers?|giving|media|publications|library|admissions?|writing_center)$|(?:^|[-_])(?:center|centre|research|institute|unit|lab|labs|chair|initiative|office|conference)(?:$|[-_])/i;
/** Graduate program sites: "MECH-ME" and "CHEN-ME-MS" below a department, "MSBA" or "OMBA" directly under a faculty. */
const GRADUATE = /(?:^|[-_])(?:ME|MS|MA|MSc|MEng|MEM|MBA|EMBA|OMBA|MSBA|MHRM|MFE|MSF|PhD|MPH|MHM|MSN|DNP|MD|MPP|MUD|MUPP|MSLD|MFA|Diploma)(?:$|[-_])/i;
const GRADUATE_TOP = /^(?:MBA|EMBA|OMBA|MSBA|MHRM|MFE|MSF|MPH|MHM|MSN|PhD)$/i;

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
  added: { page: string; section: CatalogueSection }[];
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
const clean = (s: string) => s.replace(/[\u200b]/g, '').replace(/\s+/g, ' ').trim();

export function departmentSections(pages: CataloguePage[], items: DepartmentItem[], knownSubjects?: ReadonlySet<string>): DepartmentResult {
  const store = new CatalogueStore({ institution: 'AUB', year: '', title: '', url: '', fetchedAt: '', notice: '', pages, courses: {} });
  const result: DepartmentResult = { added: [], skipped: [] };
  const sitesByWeb = new Map(items.map((i) => [i.web.toLowerCase(), i.siteTitle]));
  const ordered = [...items].sort((a, b) => KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || (b.modified ?? '').localeCompare(a.modified ?? ''));
  for (const item of ordered) {
    const title = clean(item.title);
    const pageTitle = clean(item.page ?? '');
    // A list on a page about a minor or a track ("Core Courses" on "Minor in Applied Energy")
    // is named after the page and belongs to that minor or track.
    const heading = item.kind === 'list-item' && pageTitle && !norm(title).includes(norm(pageTitle)) ? `${pageTitle}: ${title}` : title;
    const kind = [pageTitle, item.siteTitle].map((t) => classifySection(t)).find(isNamed) ?? classifySection(heading) ?? classifySection(title);
    if (item.kind === 'document' && NOT_A_LIST.test(title)) {
      result.skipped.push({ item: item.id, reason: 'a form, plan or rules document, not a list' });
      continue;
    }
    if (!kind || kind === 'requirements') {
      result.skipped.push({ item: item.id, reason: 'not a list of electives, a minor, a track or general education' });
      continue;
    }
    const refs = extractCourseRefs(item.text, knownSubjects);
    if (refs.courses.length + refs.patterns.length < 2) {
      result.skipped.push({ item: item.id, reason: 'names fewer than two courses' });
      continue;
    }
    if (item.kind === 'document' && refs.courses.length > 150) {
      result.skipped.push({ item: item.id, reason: `names ${refs.courses.length} courses: a catalogue extract covering many programs, not one list` });
      continue;
    }

    // Which catalogue page and program. A minor or track is looked up by its own name first
    // ("Minor in Applied Energy"); other lists by their site ("Bachelor of Engineering in ...").
    const parentTitle = sitesByWeb.get(item.web.toLowerCase().split('/').slice(0, -1).join('/'));
    const named = isNamed(kind);
    const names = named ? [pageTitle, title].filter((n) => n && isNamed(classifySection(n))) : [];
    const queries = [...names, item.siteTitle, siteSubject(item.siteTitle), ...(parentTitle ? [siteSubject(parentTitle)] : [])].filter(Boolean);
    const match = queries.map((q) => store.findPrograms(q, 1)[0]).find((m) => m && m.score >= 60);
    if (!match) {
      result.skipped.push({ item: item.id, reason: `no catalogue program matches "${names[0] ?? item.siteTitle}"` });
      continue;
    }
    const page = match.page;
    let context: string | undefined;
    if (named) {
      // The minor or track on that page with this name, if the catalogue lists it.
      const own = [...names, item.siteTitle]
        .flatMap((q) => store.findPrograms(q, 10))
        .find((m) => m.page.id === page.id && m.program && !IS_DEGREE.test(m.program) && m.score >= 60);
      context = own?.program;
    } else {
      // Of the page's degrees, the ones whose requirements mention this kind of elective.
      const phrase = topicPhrase(heading);
      const degrees = page.programs.filter((p) => IS_DEGREE.test(p));
      const mentioning = phrase
        ? degrees.filter((p) => page.sections.some((s) => s.context === p && s.kind === 'requirements' && norm(s.text).includes(phrase)))
        : [];
      context = mentioning.length === 1 ? mentioning[0] : mentioning.length > 1 ? undefined : match.program && IS_DEGREE.test(match.program) ? match.program : undefined;
    }
    // Already in the catalogue (department sites often repeat it)?
    const covering = page.sections.find((s) => !s.editorial && refs.courses.length > 0 && refs.courses.every((c) => s.courses.includes(c)));
    if (covering) {
      result.skipped.push({ item: item.id, reason: `already in the catalogue under "${covering.heading}"` });
      continue;
    }
    const version = result.added.find(
      (a) => a.page === page.id && a.section.context === context && a.section.kind === kind && overlap(a.section.courses, refs.courses) >= 0.8,
    );
    if (version) {
      result.skipped.push({ item: item.id, reason: `an older or duplicate version of "${version.section.heading}"` });
      continue;
    }
    result.added.push({
      page: page.id,
      section: { id: '', heading: `${heading} (department website)`, context, kind, text: item.text, ...refs, source: item.url },
    });
  }
  return result;
}
