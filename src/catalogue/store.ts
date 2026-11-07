/**
 * Read-only access to the bundled catalogue dataset: programs (majors, minors, tracks,
 * concentrations), their requirement and elective sections, course descriptions, and
 * where each course counts.
 */
import { matchesPattern, normalizeCourseCode } from './codes.js';
import type { CatalogueCourse, CatalogueData, CataloguePage, CatalogueSection, SectionKind } from './types.js';

const STOP = new Set(['and', 'of', 'in', 'the', 'for', 'with', 'program', 'programs', 'major', 'minor', 'department', 'school', 'faculty', 'degree', 'bachelor']);
const norm = (s: string) =>
  s
    .normalize('NFKD')
    .replace(/[\u0300-\u036f\u200b]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9/ ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/** "Bachelor of Engineering (BE) Major: Computer and Communications Engineering" -> "Computer and Communications Engineering". */
export function coreName(program: string): string {
  let s = program.replace(/\(.*?\)/g, ' ').replace(/:\s*\d+\s+credits.*$/i, '');
  const afterColon = /major\s*:\s*(.+)$/i.exec(s);
  if (afterColon) return afterColon[1]!.trim();
  const afterIn = /\bin\s+(.+)$/i.exec(s);
  if (afterIn) s = afterIn[1]!;
  return s.replace(/^\s*\d+\.\s*/, '').trim();
}

/** "Computer and Communications Engineering" -> "CCE". */
export function initials(name: string): string {
  return norm(name)
    .split(' ')
    .filter((w) => w && !STOP.has(w) && !/^\d/.test(w))
    .map((w) => w[0])
    .join('')
    .toUpperCase();
}

export interface ProgramMatch {
  page: CataloguePage;
  /** The program on the page that matched best, if the query named one. */
  program?: string;
  score: number;
}

const hasWords = (haystack: string, needle: string) => ` ${haystack} `.includes(` ${needle} `);
const isMinorName = (p: string) => /^\s*(?:\d+\.\s*)?minors?\b|\bminors? in\b/i.test(p) && !/concentration/i.test(p);
const isTrackName = (p: string) => /concentration|track|focus|emphasis/i.test(p);

export interface CountsFor {
  /** Program and section kind the list came from. */
  page: CataloguePage;
  program?: string;
  kind: SectionKind;
  sections: CatalogueSection[];
  courses: string[];
  patterns: string[];
  excluded: string[];
}

/** Nicknames students use that the initials rule gets wrong ("Chemical Engineering" -> "CE", like Civil). */
const ALIASES: Record<string, string> = {
  CHE: 'Chemical Engineering',
  CHEME: 'Chemical Engineering',
  CHEMICAL: 'Chemical Engineering',
  CIVIL: 'Civil Engineering',
  CE: 'Civil Engineering',
  PETROLEUM: 'Minor in Petroleum Engineering',
  ARCH: 'Bachelor of Architecture',
  BARCH: 'Bachelor of Architecture',
  NURSING: 'Bachelor of Science in Nursing',
  BSN: 'Bachelor of Science in Nursing',
  BUSINESS: 'BBA',
};

export class CatalogueStore {
  private readonly listed = new Map<string, { page: CataloguePage; section: CatalogueSection }[]>();
  private readonly subjectsByPage = new Map<string, string[]>();

  constructor(readonly data: CatalogueData) {
    for (const page of data.pages) {
      const subjectCounts = new Map<string, number>();
      for (const section of page.sections) {
        for (const code of section.courses) {
          const list = this.listed.get(code) ?? [];
          list.push({ page, section });
          this.listed.set(code, list);
          const subj = code.split(' ')[0]!;
          subjectCounts.set(subj, (subjectCounts.get(subj) ?? 0) + 1);
        }
      }
      // The subjects a department page names most (EECE for the ECE department) work as aliases.
      this.subjectsByPage.set(
        page.id,
        [...subjectCounts.entries()].sort((a, b) => b[1] - a[1]).map(([s]) => s),
      );
    }
  }

  /** The subjects a page names most, e.g. ["EECE", "CMPS"] for the ECE department. */
  primarySubjects(pageId: string, n = 2): string[] {
    return (this.subjectsByPage.get(pageId) ?? []).slice(0, n);
  }

  get meta() {
    const { institution, year, title, url, fetchedAt, notice } = this.data;
    return { institution, year, title, url, fetchedAt, notice };
  }

  /** Rank pages and programs for a free-text name: "CCE", "computer science", "minor in data science", "EECE". */
  findPrograms(query: string, limit = 5): ProgramMatch[] {
    const alias = ALIASES[query.trim().toUpperCase().replace(/\s+/g, '')];
    if (alias) query = alias;
    const q = norm(query);
    if (!q) return [];
    const qCompact = q.replace(/\s+/g, '').toUpperCase();
    const wantsMinor = /\bminor\b/.test(q);
    const wantsTrack = /\b(?:concentration|track|focus|emphasis)\b/.test(q);
    const qWords = q.split(' ').filter((w) => !STOP.has(w) && w.length > 1);
    const matches: ProgramMatch[] = [];
    for (const page of this.data.pages) {
      let best: ProgramMatch = { page, score: 0 };
      const consider = (score: number, program?: string) => {
        if (score > best.score) best = { page, program, score };
      };
      for (const program of page.programs) {
        const core = norm(coreName(program));
        const full = norm(program);
        const abbr = initials(coreName(program));
        const fullWords = full.split(' ');
        // Query words may be the program's initials ("AI concentration").
        const wordHit = (w: string) => fullWords.includes(w) || (abbr.length >= 2 && w.toUpperCase() === abbr);
        let score = 0;
        if (abbr.length >= 2 && abbr === qCompact) score = 95;
        else if (core === q || full === q) score = 90;
        else if (core && (hasWords(q, core) || hasWords(full, q))) score = 75;
        else if (qWords.length) score = Math.round((70 * qWords.filter(wordHit).length) / qWords.length);
        // Prefer the closest name: "Architecture" over "Landscape Architecture".
        if (score) score -= 2 * core.split(' ').filter((w) => w && !STOP.has(w) && !qWords.includes(w)).length;
        if (score && wantsMinor !== isMinorName(program)) score -= 20;
        if (score && wantsTrack && !isTrackName(program)) score -= 10;
        consider(score, program);
      }
      const title = norm(page.title);
      if (hasWords(title, q)) consider(qWords.length === 1 && q.length <= 5 ? 80 : 70);
      else if (qWords.length) consider(Math.round((50 * qWords.filter((w) => title.split(' ').includes(w)).length) / qWords.length));
      if (this.subjectsByPage.get(page.id)?.[0] === qCompact) consider(65);
      if (best.score >= 30) matches.push(best);
    }
    return matches.sort((a, b) => b.score - a.score).slice(0, limit);
  }

  /** Does a section belong to the matched program (its own, or a shared list that names it)? */
  private belongs(match: ProgramMatch, s: CatalogueSection): boolean {
    const { page, program } = match;
    if (!program) return true;
    const short = initials(coreName(program));
    return (
      s.context === program ||
      s.heading === program ||
      (short.length >= 2 && new RegExp(`\\b${short}\\b`).test(s.heading)) ||
      (!s.context && !page.programs.includes(s.heading))
    );
  }

  /**
   * Sections for a program. With a kind, every section of that kind on the department page is
   * returned (shared lists such as "Pre-Approved Electives (CCE and ECE)"), the program's own first.
   */
  sectionsFor(match: ProgramMatch, kind?: SectionKind): CatalogueSection[] {
    const pool = kind ? match.page.sections.filter((s) => s.kind === kind) : match.page.sections.filter((s) => this.belongs(match, s));
    return [...pool.filter((s) => this.belongs(match, s)), ...pool.filter((s) => !this.belongs(match, s))];
  }

  /**
   * The courses a program's own sections of one kind name, e.g. electives for CCE (its lists plus
   * shared ones that name it, not a concentration's or minor's). `list` narrows by heading words,
   * e.g. "pre-approved" or "science".
   */
  countsFor(programQuery: string, kind: SectionKind, list?: string): CountsFor | null {
    const match = this.findPrograms(programQuery, 1)[0];
    if (!match) return null;
    const ofKind = match.page.sections.filter((s) => s.kind === kind);
    const own = ofKind.filter((s) => this.belongs(match, s));
    let sections = own.length ? own : ofKind;
    if (list) {
      const words = norm(list).split(' ').filter(Boolean);
      sections = sections.filter((s) => words.every((w) => norm(`${s.heading} ${s.context ?? ''}`).includes(w)));
    }
    if (!sections.length) return null;
    // An exclusion belongs to its own list: EECE 312 is not an "EECE elective (except EECE 312)" but
    // is still an "undergraduate elective (EECE 3xx)". Excluded means no list takes the course.
    const takes = (c: string, s: CatalogueSection) => !s.excluded.includes(c) && (s.courses.includes(c) || s.patterns.some((p) => matchesPattern(c, p)));
    const excluded = [...new Set(sections.flatMap((s) => s.excluded))].filter((c) => !sections.some((s) => takes(c, s)));
    const courses = [...new Set(sections.flatMap((s) => s.courses))].filter((c) => !excluded.includes(c));
    const patterns = [...new Set(sections.flatMap((s) => s.patterns))];
    return { page: match.page, program: match.program, kind, sections, courses, patterns, excluded };
  }

  course(raw: string): CatalogueCourse | undefined {
    const code = normalizeCourseCode(raw);
    if (!code) return undefined;
    // Lettered variants ("CHLA 211A") share the base course's description.
    return this.data.courses[code] ?? this.data.courses[code.replace(/[A-Z]$/, '')];
  }

  /** Requirement, elective, track, minor and GE sections that name a course (or a level pattern covering it). */
  listedIn(raw: string): { page: CataloguePage; section: CatalogueSection }[] {
    const code = normalizeCourseCode(raw);
    if (!code) return [];
    const direct = this.listed.get(code) ?? [];
    const byPattern = this.data.pages.flatMap((page) =>
      page.sections.filter((s) => s.patterns.some((p) => matchesPattern(code, p)) && !s.excluded.includes(code)).map((section) => ({ page, section })),
    );
    const seen = new Set<string>();
    return [...direct, ...byPattern].filter((x) => !seen.has(x.section.id) && seen.add(x.section.id));
  }

  /** Full-text search over section headings and text, and course titles and descriptions. */
  search(query: string, opts: { kind?: SectionKind | 'course'; limit?: number } = {}) {
    const words = norm(query)
      .split(' ')
      .filter((w) => w.length > 1 && !STOP.has(w));
    if (!words.length) return [];
    const hits: { score: number; type: 'section' | 'course'; page?: CataloguePage; section?: CatalogueSection; course?: CatalogueCourse }[] = [];
    const scoreText = (heading: string, body: string) => {
      const h = norm(heading);
      const b = norm(body);
      let score = 0;
      for (const w of words) score += (h.includes(w) ? 3 : 0) + (b.includes(w) ? 1 : 0);
      return words.every((w) => h.includes(w) || b.includes(w)) ? score + 2 : 0;
    };
    if (opts.kind !== 'course') {
      for (const page of this.data.pages)
        for (const section of page.sections) {
          if (opts.kind && section.kind !== opts.kind) continue;
          const score = scoreText(`${page.title} ${section.context ?? ''} ${section.heading}`, section.text);
          if (score) hits.push({ score, type: 'section', page, section });
        }
    }
    if (!opts.kind || opts.kind === 'course') {
      for (const course of Object.values(this.data.courses)) {
        const score = scoreText(`${course.code} ${course.title}`, course.description);
        if (score) hits.push({ score, type: 'course', course });
      }
    }
    return hits.sort((a, b) => b.score - a.score).slice(0, opts.limit ?? 10);
  }
}

/** A short excerpt around the first query word, for search results. */
export function snippet(text: string, query: string, size = 220): string {
  const words = norm(query).split(' ').filter((w) => w.length > 2);
  const lower = text.toLowerCase();
  const at = words.map((w) => lower.indexOf(w)).filter((i) => i >= 0).sort((a, b) => a - b)[0] ?? 0;
  const start = Math.max(0, at - Math.floor(size / 3));
  return (start > 0 ? '…' : '') + text.slice(start, start + size).replace(/\s+/g, ' ').trim() + (start + size < text.length ? '…' : '');
}
