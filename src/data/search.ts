import { matchesPattern } from '../catalogue/codes.js';
import { normalizeCourseKey } from '../scheduler/generate.js';
import type { Course, Day, Section } from '../domain/types.js';

export interface SectionFilters {
  /** Only sections whose timed meetings all fall on these days. */
  days?: Day[];
  /** Only sections whose meetings all start at or after this time (minutes). */
  startAfter?: number | null;
  /** Only sections whose meetings all end at or before this time (minutes). */
  endBefore?: number | null;
  /** Case-insensitive substring of an instructor name. */
  instructor?: string;
  /** Case-insensitive substring of a course attribute, e.g. "Quantitative". */
  attribute?: string;
  /** Exclude sections known to be full (unknown seat counts are kept). */
  openSeatsOnly?: boolean;
  /** Case-insensitive substring of the campus, e.g. "Byblos". */
  campus?: string;
  /** Only these courses ("EECE 412"), e.g. a program's elective list from the catalogue. */
  onlyCourses?: string[];
  /** ...or courses matching these level patterns ("MECH 5xx", "EECE 300+"). */
  onlyPatterns?: string[];
  /** Never these courses ("except EECE 312" in a list). */
  excludeCourses?: string[];
}

export interface CourseHit {
  course: Course;
  matchingSections: Section[];
  totalSections: number;
}

const norm = (s: string) =>
  s
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();

export function sectionMatches(s: Section, f: SectionFilters): boolean {
  const timed = s.meetings.filter((m) => m.start !== null && m.days.length > 0);
  if (f.days?.length && !timed.every((m) => m.days.every((d) => f.days!.includes(d)))) return false;
  if (f.startAfter != null && !timed.every((m) => m.start! >= f.startAfter!)) return false;
  if (f.endBefore != null && !timed.every((m) => m.end! <= f.endBefore!)) return false;
  if (f.instructor && !s.instructors.some((n) => norm(n).includes(norm(f.instructor!)))) return false;
  if (f.attribute && !s.attributes.some((a) => norm(a).includes(norm(f.attribute!)))) return false;
  if (f.openSeatsOnly && s.seats && s.seats.remaining <= 0) return false;
  if (f.campus && !(s.campus && norm(s.campus).includes(norm(f.campus)))) return false;
  return true;
}

/**
 * How well a free-text query matches a course: 0 = no match. Exact course codes rank
 * above subject matches, which rank above code fragments, title words and instructors.
 */
export function courseMatchScore(c: Course, query: string, sections: Section[]): number {
  const q = query.trim();
  if (!q) return 1;
  if (normalizeCourseKey(q) === c.key) return 100;
  const nq = norm(q).replace(/\s+/g, ' ');
  if (/^[a-z]{2,5}$/.test(nq) && norm(c.subject) === nq) return 50;
  if (norm(c.key).replace(' ', '').includes(nq.replace(/\s+/g, ''))) return 30;
  const words = nq.split(' ').filter((w) => w.length > 1);
  const title = norm(c.title);
  if (words.length && words.every((w) => title.includes(w))) return 20;
  // Instructor name in the free text.
  return sections.some((s) => s.instructors.some((n) => norm(n).includes(nq))) ? 10 : 0;
}

/** Does the free-text query match a course (by key, subject, number, title words or instructor)? */
export function courseMatchesQuery(c: Course, query: string, sections: Section[]): boolean {
  return courseMatchScore(c, query, sections) > 0;
}

export function searchCatalog(courses: Course[], sections: Section[], query: string, filters: SectionFilters, limit = 25): CourseHit[] {
  const byCourse = new Map<string, Section[]>();
  for (const s of sections) byCourse.set(s.courseKey, [...(byCourse.get(s.courseKey) ?? []), s]);
  const scored: { hit: CourseHit; score: number }[] = [];
  const only = filters.onlyCourses || filters.onlyPatterns ? new Set(filters.onlyCourses ?? []) : null;
  for (const c of courses) {
    if (only && !only.has(c.key) && !(filters.onlyPatterns ?? []).some((p) => matchesPattern(c.key, p))) continue;
    if (filters.excludeCourses?.includes(c.key)) continue;
    const secs = byCourse.get(c.key) ?? [];
    const score = courseMatchScore(c, query, secs);
    if (score === 0) continue;
    const matching = secs.filter((s) => sectionMatches(s, filters));
    if (matching.length === 0) continue;
    scored.push({ hit: { course: c, matchingSections: matching, totalSections: secs.length }, score });
  }
  // Best matches first; ties keep catalog (course code) order.
  return scored
    .map((x, i) => ({ ...x, i }))
    .sort((a, b) => b.score - a.score || a.i - b.i)
    .slice(0, limit)
    .map((x) => x.hit);
}
