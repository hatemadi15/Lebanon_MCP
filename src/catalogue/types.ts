/** What a section of a program page is about. Study plans and academic rules are left out on purpose. */
export type SectionKind = 'requirements' | 'electives' | 'track' | 'minor' | 'general-education';

export interface CatalogueSection {
  /** Stable within a dataset: "<page id>#<n>". */
  id: string;
  heading: string;
  /** The degree, minor, track or concentration a generic heading belongs to ("Minor in Applied Energy" for "Minor Requirements"). */
  context?: string;
  kind: SectionKind;
  /** Official wording, lightly formatted: list items start with "- ", table rows use " | ". */
  text: string;
  /** Courses named in the text, shorthand expanded ("MECH 310, 320" -> MECH 310, MECH 320). */
  courses: string[];
  /** Courses named after "except", "excluding"... */
  excluded: string[];
  /** Level patterns, e.g. "EECE 4xx". */
  patterns: string[];
  /** Set when the section comes from a department page rather than the catalogue itself. */
  source?: string;
  /** Written by Lebanon Course Planner (e.g. where the catalogue refers to a list it does not publish), not catalogue wording. */
  editorial?: boolean;
}

export interface CataloguePage {
  /** Catalogue page name, e.g. "msfea-dme". */
  id: string;
  title: string;
  /** FAS, MSFEA, OSB, FAFS, FHS or HSON. */
  faculty: string;
  url: string;
  /** Degrees, minors, tracks and concentrations named on the page. */
  programs: string[];
  sections: CatalogueSection[];
  /**
   * Set when the page comes from an earlier catalogue because the current one has no page for the
   * program, e.g. "2025-26" for AUB's Computer Science and Engineering (CSE) major. Tools label it.
   */
  catalogueYear?: string;
}

export interface CatalogueCourse {
  code: string;
  title: string;
  /** As printed, e.g. "3" or "0-3". */
  credits?: string;
  description: string;
  prerequisites?: string;
  corequisites?: string;
  /** Faculty whose catalogue section lists the course. */
  faculty?: string;
}

export interface CatalogueData {
  institution: 'AUB' | 'LAU';
  /** Academic year of the catalogue, e.g. "2026-27". */
  year: string;
  title: string;
  url: string;
  fetchedAt: string;
  /** Copyright notice to show with anything taken from the catalogue. */
  notice: string;
  pages: CataloguePage[];
  courses: Record<string, CatalogueCourse>;
}
