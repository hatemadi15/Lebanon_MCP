import type { Course, LinkRule, Section, Term } from '../domain/types.js';
import type { CourseHit, SectionFilters } from './search.js';

export type Institution = 'AUB' | 'LAU';

export interface TermInfo extends Term {
  institution: Institution;
  /** Provenance; null when the term has not been ingested yet. */
  source: string | null;
  sourceUrl: string | null;
  fetchedAt: string | null;
}

/** Read-only access to the course catalog, independent of where it is stored. */
export interface CatalogRepository {
  listTerms(institution?: Institution): Promise<TermInfo[]>;
  getTerm(institution: Institution, termCode: string): Promise<TermInfo | null>;
  searchCourses(institution: Institution, termCode: string, query: string, filters: SectionFilters, limit?: number): Promise<CourseHit[]>;
  getCourse(institution: Institution, termCode: string, courseKey: string): Promise<Course | null>;
  getSections(institution: Institution, termCode: string, courseKeys: string[]): Promise<Section[]>;
  getSectionsByCrn(institution: Institution, termCode: string, crns: string[]): Promise<Section[]>;
  getLinkRules(institution: Institution, termCode: string, courseKeys: string[]): Promise<LinkRule[]>;
}
