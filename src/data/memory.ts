import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { CatalogSnapshot, Term } from '../domain/types.js';
import type { CatalogRepository, Institution, TermInfo } from './repository.js';
import { searchCatalog } from './search.js';

export interface FixtureFile {
  terms: Term[];
  snapshot: CatalogSnapshot;
}

const FIXTURES = join(import.meta.dirname, '..', '..', 'fixtures');

/** Snapshot files served in fixture mode (and seeded into local PGlite). */
export const FIXTURE_FILES = [join(FIXTURES, 'aub', '202710.json'), join(FIXTURES, 'resis', 'aub-202720.json'), join(FIXTURES, 'resis', 'lau-202710.json')];

export const readFixture = (path: string): FixtureFile => JSON.parse(readFileSync(path, 'utf8'));

/** Catalog served from in-memory snapshots (the bundled fixtures, or tests). */
export class MemoryCatalog implements CatalogRepository {
  constructor(
    private readonly terms: TermInfo[],
    private readonly snapshots: CatalogSnapshot[],
  ) {}

  static fromFixtureFiles(paths: string[] = FIXTURE_FILES): MemoryCatalog {
    return MemoryCatalog.fromFixtures(paths.map(readFixture));
  }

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
}
