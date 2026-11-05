import { formatMinutes } from '../domain/time.js';
import type { Section } from '../domain/types.js';
import type { TermInfo } from '../data/repository.js';

export const NOT_REGISTRATION =
  'Planning aid only: this tool cannot register you for courses. Register through your university system (AUBsis / Banner), and verify sections, times, seats and restrictions there first.';

export interface Provenance {
  institution: string;
  term: { code: string; name: string };
  source: string;
  source_url: string | null;
  /** ISO timestamp of when the underlying data was fetched. */
  data_as_of: string | null;
  notice: string;
}

export function provenance(t: TermInfo): Provenance {
  return {
    institution: t.institution,
    term: { code: t.code, name: t.name },
    source: t.source ?? 'not ingested',
    source_url: t.sourceUrl,
    data_as_of: t.fetchedAt,
    notice: NOT_REGISTRATION,
  };
}

export function compactSection(s: Section, detail = false) {
  return {
    crn: s.crn,
    course: s.courseKey,
    section: s.section,
    title: s.title,
    type: s.scheduleType,
    credits: s.credits,
    instructors: s.instructors,
    meetings: s.meetings.map((m) => ({
      days: m.days.join('') || 'TBA',
      start: formatMinutes(m.start),
      end: formatMinutes(m.end),
      type: m.scheduleType,
      ...(detail ? { location: m.location, dates: m.startDate && m.endDate ? `${m.startDate} to ${m.endDate}` : null } : {}),
    })),
    seats: s.seats ? { capacity: s.seats.capacity, enrolled: s.seats.enrolled, remaining: s.seats.remaining } : null,
    ...(detail ? { attributes: s.attributes, restrictions: s.restrictions, campus: s.campus, method: s.instructionalMethod } : {}),
  };
}
