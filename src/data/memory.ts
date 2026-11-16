import type { CatalogSnapshot, Section, Term } from '../domain/types.js';
import type { CatalogRepository, CourseOffering, Institution, TermInfo } from './repository.js';
import { searchCatalog } from './search.js';

export interface FixtureFile {
  terms: Term[];
  snapshot: CatalogSnapshot;
}

const byNatural = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true });

/** One term's sections of a course, summarised: section codes, instructors and titles, without repeats. */
export function summarizeOffering(termCode: string, sections: Section[]): CourseOffering {
  const instructors = [...new Set(sections.flatMap((s) => [...s.instructors, ...s.meetings.flatMap((m) => m.instructors)]))];
  return {
    termCode,
    sections: sections.length,
    sectionCodes: [...new Set(sections.map((s) => s.section))].sort(byNatural),
    instructors: instructors.sort(byNatural),
    titles: [...new Set(sections.map((s) => s.title))].sort(byNatural),
  };
}

/** Catalog served from in-memory snapshots (the bundled fixtures, or tests). */
export class MemoryCatalog implements CatalogRepository {
  constructor(
    private readonly terms: TermInfo[],
    private readonly snapshots: CatalogSnapshot[],
  ) {}

  static fromSnapshot(snapshot: CatalogSnapshot, allTerms: Term[] = [snapshot.term]): MemoryCatalog {
    return MemoryCatalog.fromFixtures([{ terms: allTerms, snapshot }]);
  }

  /** Merge several snapshots; term lists are unioned per institution (sources may list different terms). */
  static fromFixtures(files: FixtureFile[]): MemoryCatalog {
    const terms = new Map<string, TermInfo>();
    for (const { terms: list, snapshot } of files) {
      for (const t of [...list, snapshot.term]) {
        const key = `${snapshot.institution}:${t.code}`;
        const prev = terms.get(key);
        const has = t.code === snapshot.term.code;
        terms.set(key, {
          institution: snapshot.institution,
          code: t.code,
          name: prev?.name ?? t.name,
          viewOnly: prev?.viewOnly ?? t.viewOnly,
          source: has ? snapshot.source : (prev?.source ?? null),
          sourceUrl: has ? snapshot.sourceUrl : (prev?.sourceUrl ?? null),
          fetchedAt: has ? snapshot.fetchedAt : (prev?.fetchedAt ?? null),
        });
      }
    }
    const sorted = [...terms.values()].sort((a, b) => a.institution.localeCompare(b.institution) || b.code.localeCompare(a.code));
    return new MemoryCatalog(sorted, files.map((f) => f.snapshot));
  }

  private snap(institution: Institution, termCode: string) {
    return this.snapshots.find((s) => s.institution === institution && s.term.code === termCode);
  }

  async listTerms(institution?: Institution) {
    return this.terms.filter((t) => !institution || t.institution === institution);
  }
  async getTerm(institution: Institution, termCode: string) {
    return this.terms.find((t) => t.institution === institution && t.code === termCode) ?? null;
  }
  async searchCourses(institution: Institution, termCode: string, query: string, filters: Parameters<typeof searchCatalog>[3], limit = 25) {
    const s = this.snap(institution, termCode);
    return s ? searchCatalog(s.courses, s.sections, query, filters, limit) : [];
  }
  async getCourse(institution: Institution, termCode: string, courseKey: string) {
    return this.snap(institution, termCode)?.courses.find((c) => c.key === courseKey) ?? null;
  }
  async getSections(institution: Institution, termCode: string, courseKeys: string[]) {
    return this.snap(institution, termCode)?.sections.filter((s) => courseKeys.includes(s.courseKey)) ?? [];
  }
  async getSectionsByCrn(institution: Institution, termCode: string, crns: string[]) {
    return this.snap(institution, termCode)?.sections.filter((s) => crns.includes(s.crn)) ?? [];
  }
  async getLinkRules(institution: Institution, termCode: string, courseKeys: string[]) {
    return this.snap(institution, termCode)?.linkRules.filter((r) => courseKeys.includes(r.courseKey)) ?? [];
  }
  async courseOfferings(institution: Institution, courseKey: string) {
    return this.snapshots
      .filter((s) => s.institution === institution)
      .map((s) => summarizeOffering(s.term.code, s.sections.filter((x) => x.courseKey === courseKey)))
      .filter((o) => o.sections > 0)
      .sort((a, b) => b.termCode.localeCompare(a.termCode));
  }
}
