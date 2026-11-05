import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { CatalogSnapshot, Term } from '../domain/types.js';
import type { CatalogRepository, Institution, TermInfo } from './repository.js';
import { searchCatalog } from './search.js';

/** Catalog served from in-memory snapshots (the bundled fixture, or tests). */
export class MemoryCatalog implements CatalogRepository {
  constructor(
    private readonly terms: TermInfo[],
    private readonly snapshots: CatalogSnapshot[],
  ) {}

  static fromFixtureFile(path = join(import.meta.dirname, '..', '..', 'fixtures', 'aub', '202710.json')): MemoryCatalog {
    const { terms, snapshot } = JSON.parse(readFileSync(path, 'utf8')) as { terms: Term[]; snapshot: CatalogSnapshot };
    return MemoryCatalog.fromSnapshot(snapshot, terms);
  }

  static fromSnapshot(snapshot: CatalogSnapshot, allTerms: Term[] = [snapshot.term]): MemoryCatalog {
    const infos: TermInfo[] = allTerms.map((t) => {
      const has = t.code === snapshot.term.code;
      return {
        ...t,
        institution: snapshot.institution,
        source: has ? snapshot.source : null,
        sourceUrl: has ? snapshot.sourceUrl : null,
        fetchedAt: has ? snapshot.fetchedAt : null,
      };
    });
    return new MemoryCatalog(infos, [snapshot]);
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
}
