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

/** Does the free-text query match a course (by key, subject, number or title words)? */
export function courseMatchesQuery(c: Course, query: string, sections: Section[]): boolean {
  const q = query.trim();
  if (!q) return true;
  const key = normalizeCourseKey(q);
  if (key === c.key) return true;
  const nq = norm(q).replace(/\s+/g, ' ');
  if (norm(c.key).replace(' ', '').includes(nq.replace(/\s+/g, ''))) return true;
  if (/^[a-z]{2,5}$/.test(nq) && norm(c.subject) === nq) return true;
  const words = nq.split(' ').filter((w) => w.length > 1);
  const title = norm(c.title);
  if (words.length && words.every((w) => title.includes(w))) return true;
  // Instructor name in the free text.
  return sections.some((s) => s.instructors.some((n) => norm(n).includes(nq)));
}

export function searchCatalog(courses: Course[], sections: Section[], query: string, filters: SectionFilters, limit = 25): CourseHit[] {
  const byCourse = new Map<string, Section[]>();
  for (const s of sections) byCourse.set(s.courseKey, [...(byCourse.get(s.courseKey) ?? []), s]);
  const hits: CourseHit[] = [];
  for (const c of courses) {
    const secs = byCourse.get(c.key) ?? [];
    if (!courseMatchesQuery(c, query, secs)) continue;
    const matching = secs.filter((s) => sectionMatches(s, filters));
    if (matching.length === 0) continue;
    hits.push({ course: c, matchingSections: matching, totalSections: secs.length });
  }
  return hits.slice(0, limit);
}
