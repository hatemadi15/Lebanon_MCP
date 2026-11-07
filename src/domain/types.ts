/** Banner day codes: M T W R(Thu) F S U(Sun). */
export const DAYS = ['M', 'T', 'W', 'R', 'F', 'S', 'U'] as const;
export type Day = (typeof DAYS)[number];

export const DAY_NAMES: Record<Day, string> = {
  M: 'Monday',
  T: 'Tuesday',
  W: 'Wednesday',
  R: 'Thursday',
  F: 'Friday',
  S: 'Saturday',
  U: 'Sunday',
};

/** All clock times are local wall-clock minutes after midnight in Asia/Beirut. */
export const CAMPUS_TIME_ZONE = 'Asia/Beirut';

export interface Term {
  /** Banner term code, e.g. "202710" = Fall 2026-2027 at AUB. */
  code: string;
  name: string;
  /** Banner marks terms that are not open for registration as "(View only)". Null when the source does not say. */
  viewOnly: boolean | null;
}

export interface Meeting {
  days: Day[];
  /** Minutes after midnight (Asia/Beirut); null when the time is TBA. */
  start: number | null;
  end: number | null;
  location: string | null;
  /** e.g. "Lecture", "Lab", "Recitation". */
  scheduleType: string;
  /** ISO dates (YYYY-MM-DD) of the meeting date range, when published. */
  startDate: string | null;
  endDate: string | null;
  instructors: string[];
}

export interface Seats {
  capacity: number;
  enrolled: number;
  /** Banner reports negative values when a section is over-enrolled. */
  remaining: number;
  waitlistCapacity: number | null;
  waitlistEnrolled: number | null;
}

export interface Section {
  /** Stable id: `${termCode}:${crn}`. */
  id: string;
  termCode: string;
  crn: string;
  subject: string;
  courseNumber: string;
  /** "EECE 230" */
  courseKey: string;
  /** Section code, e.g. "1", "10", "E1". */
  section: string;
  title: string;
  /** The section's component, e.g. "Lecture", "Recitation", "Lab", "Active Learning". */
  scheduleType: string;
  credits: number | null;
  attributes: string[];
  levels: string[];
  campus: string | null;
  instructionalMethod: string | null;
  meetings: Meeting[];
  /** Unique instructor names across meetings, primary first. */
  instructors: string[];
  /** Seat counts come from a per-section detail page; null when not fetched. */
  seats: Seats | null;
  restrictions: string[];
  /** When the source last refreshed this section (ISO, UTC); null when unknown. */
  updatedAt: string | null;
}

export interface Course {
  /** "EECE 230" */
  key: string;
  subject: string;
  number: string;
  title: string;
  /** Highest credit value among the course's sections (recitations often carry 0). */
  credits: number | null;
  attributes: string[];
}

/**
 * A rule saying which sections of a course must be taken together.
 *
 * `components` lists the schedule types a student must pick one of each from
 * (e.g. ["Lecture", "Recitation"]). `pairs`, when known, restricts which
 * secondary sections are allowed with which primary section (Banner "link
 * identifiers"); when absent, any combination of one section per component is
 * treated as valid and responses carry a note asking the student to verify.
 */
export interface LinkRule {
  courseKey: string;
  components: string[];
  /** primary section id -> allowed secondary section ids */
  pairs?: Record<string, string[]>;
  /** Where the rule came from: "inferred" from section types, or an explicit source. */
  basis: 'inferred' | 'banner-link-id' | 'resis';
}

export interface CatalogSnapshot {
  institution: 'AUB' | 'LAU';
  source: string;
  sourceUrl: string;
  term: Term;
  /** ISO timestamp when the source data was fetched. */
  fetchedAt: string;
  courses: Course[];
  sections: Section[];
  linkRules: LinkRule[];
}
