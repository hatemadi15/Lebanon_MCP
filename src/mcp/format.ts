import { formatMinutes } from '../domain/time.js';
import type { Section } from '../domain/types.js';
import type { TermInfo } from '../data/repository.js';

export const NOT_REGISTRATION =
  'Planning aid only: this tool cannot register you for courses. Register through your university system (AUBsis / Banner), and verify sections, times, seats and restrictions there first.';

/** Where saved schedules live. Models otherwise guess "in Resis" because the course data comes from Resis. */
export const STORED_HERE =
  'Saved in Lebanon Course Planner (this connector) only. It does not appear in Resis, AUBsis or Banner: this service has no access to anyone\'s Resis or university account.';

/** Attached to results for a past term, so a model presents it as history, not as something to register for. */
export const PAST_TERM_NOTE =
  'A past term, kept for history: use it to see when a course was offered and who taught it. Seat numbers are final, and schedules can only be built for current terms (see list_terms).';

export interface Provenance {
  institution: string;
  term: { code: string; name: string };
  term_status?: 'past';
  past_term_note?: string;
  source: string;
  source_url: string | null;
  /** ISO timestamp of when the underlying data was fetched. */
  data_as_of: string | null;
  freshness?: string;
  notice: string;
}

/** Resis refreshes roughly 100 sections an hour, so a term's lastUpdate is the newest data, not the oldest. */
export const RESIS_FRESHNESS =
  'data_as_of is when Resis last updated this term. Resis refreshes sections gradually (about 100 per hour), so check each section\'s "updated" time: sections, and especially seat counts, can be a day or more out of date.';

export function provenance(t: TermInfo & { status?: string }): Provenance {
  return {
    institution: t.institution,
    term: { code: t.code, name: t.name },
    ...(t.status === 'past' ? { term_status: 'past' as const, past_term_note: PAST_TERM_NOTE } : {}),
    source: t.source ?? 'not ingested',
    source_url: t.sourceUrl,
    data_as_of: t.fetchedAt,
    ...(t.source && /resis/i.test(t.source) ? { freshness: RESIS_FRESHNESS } : {}),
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
    ...(s.updatedAt ? { updated: s.updatedAt } : {}),
    ...(detail ? { attributes: s.attributes, restrictions: s.restrictions, campus: s.campus, method: s.instructionalMethod } : {}),
  };
}
