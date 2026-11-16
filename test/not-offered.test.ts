import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config.js';
import type { CatalogSnapshot, Course, Section, Term } from '../src/domain/types.js';
import { MemoryCatalog } from '../src/data/memory.js';
import { createApp } from '../src/http/app.js';
import { resolveTerm, seasonYear } from '../src/mcp/server.js';
import { MemoryRateLimiter } from '../src/security/rate-limit.js';

/**
 * A student asks whether EECE 503F is offered this semester. AUB's EECE 503 letters are separate
 * special topics: this Fall has 503G and 503I, and 503F only runs in Spring.
 */
const TERMS: Term[] = [
  { code: '202720', name: 'Spring 2026-2027', viewOnly: null },
  { code: '202710', name: 'Fall 2026-2027', viewOnly: null },
  { code: '202620', name: 'Spring 2025-2026', viewOnly: null },
  { code: '202610', name: 'Fall 2025-2026', viewOnly: null },
];

const course = (key: string, title: string): Course => {
  const [subject, number] = key.split(' ') as [string, string];
  return { key, subject, number, title, credits: 3, attributes: [] } as unknown as Course;
};
const section = (termCode: string, crn: string, key: string, title: string): Section => {
  const [subject, number] = key.split(' ') as [string, string];
  return {
    id: `${termCode}:${crn}`,
    termCode,
    crn,
    subject,
    courseNumber: number,
    courseKey: key,
    section: '1',
    title,
    scheduleType: 'Lecture',
    credits: 3,
    attributes: [],
    levels: ['Undergraduate'],
    campus: 'Main Campus',
    instructionalMethod: null,
    meetings: [{ days: ['T', 'R'], start: 750, end: 825, location: null, scheduleType: 'Lecture', startDate: null, endDate: null, instructors: [] }],
    instructors: [],
    seats: { capacity: 30, enrolled: 10, remaining: 20, waitlistCapacity: null, waitlistEnrolled: null },
    restrictions: [],
    updatedAt: null,
  } as unknown as Section;
};
const snapshot = (term: Term, courses: [string, string][]): CatalogSnapshot =>
  ({
    institution: 'AUB',
    source: 'Resis (resis.org), test snapshot',
    sourceUrl: 'https://resis.org',
    term,
    fetchedAt: '2026-11-13T20:00:00Z',
    courses: courses.map(([k, t]) => course(k, t)),
    sections: courses.map(([k, t], i) => section(term.code, `${term.code.slice(-2)}${100 + i}`, k, t)),
    linkRules: [],
  }) as unknown as CatalogSnapshot;

const catalog = MemoryCatalog.fromFixtures([
  {
    terms: TERMS,
    snapshot: snapshot(TERMS[1]!, [
      ['EECE 503G', 'Sp.Tp.in Ethical Hacking'],
      ['EECE 503I', 'The Business of Engineering'],
      ['EECE 321', 'Computer Organization'],
      ['EECE 321L', 'Computer Organization Laborat.'],
    ]),
  },
  { terms: TERMS, snapshot: snapshot(TERMS[0]!, [['EECE 503F', 'Sp.Tp: Example Topic']]) },
]);

const app = createApp({
  config: loadConfig({ NODE_ENV: 'test', PUBLIC_BASE_URL: 'https://planner.test' } as NodeJS.ProcessEnv),
  catalog,
  rateLimiter: new MemoryRateLimiter(),
});
async function call(name: string, args: Record<string, unknown>) {
  const client = new Client({ name: 'test', version: '1.0.0' });
  await client.connect(new StreamableHTTPClientTransport(new URL('https://planner.test/mcp'), { fetch: async (url, init) => app.fetch(new Request(url, init)) }));
  const r = await client.callTool({ name, arguments: args });
  return { isError: Boolean(r.isError), data: r.structuredContent as Record<string, any>, text: JSON.stringify(r.content) };
}

describe('term names', () => {
  it('reads AUB academic-year names as calendar terms', () => {
    expect(seasonYear('Fall 2026-2027')).toEqual({ season: 'fall', year: 2026 });
    expect(seasonYear('Spring 2026-2027')).toEqual({ season: 'spring', year: 2027 });
    expect(seasonYear('Summer 2025-2026')).toEqual({ season: 'summer', year: 2026 });
    expect(seasonYear('Fall 2026')).toEqual({ season: 'fall', year: 2026 });
    expect(seasonYear('Online Fall 1 2026-2027')).toBeNull();
  });

  it('takes "Fall 2026" to mean Fall 2026-2027, not Fall 2025-2026', async () => {
    const t = await resolveTerm(catalog, 'AUB', 'Fall 2026');
    expect(typeof t === 'string' ? t : t.code).toBe('202710');
  });

  it('takes "Spring 2027" to mean Spring 2026-2027', async () => {
    const t = await resolveTerm(catalog, 'AUB', 'Spring 2027');
    expect(typeof t === 'string' ? t : t.code).toBe('202720');
  });

  it('prefers the only matching term that has timetable data', async () => {
    const t = await resolveTerm(catalog, 'AUB', 'fall');
    expect(typeof t === 'string' ? t : t.code).toBe('202710');
  });

  it('still asks when the name is really ambiguous', async () => {
    const t = await resolveTerm(catalog, 'AUB', '2026');
    expect(t).toMatch(/matches several terms/);
  });
});

describe('a course that is not offered', () => {
  it('get_sections says so plainly, and names the same-number topics and other terms', async () => {
    const { isError, data } = await call('get_sections', { term: 'Fall 2026', course: 'eece503f' });
    expect(isError).toBe(false);
    expect(data.offered).toBe(false);
    expect(data.message).toBe('EECE 503F has no sections in Fall 2026-2027.');
    expect(data.same_number_this_term.map((c: { course: string }) => c.course)).toEqual(['EECE 503G', 'EECE 503I']);
    expect(data.offered_in_other_terms).toEqual([{ term: '202720', term_name: 'Spring 2026-2027', status: 'current' }]);
    expect(data.note).toMatch(/special topics/);
  });

  it('search_courses gives an accurate empty result for a course code', async () => {
    const { data, text } = await call('search_courses', { term: 'Fall 2026-2027', query: 'EECE 503F' });
    expect(data.results).toEqual([]);
    expect(data.note).toBe('No course in Fall 2026-2027 matches "EECE 503F".');
    expect(text).not.toMatch(/Only some courses are loaded/);
    expect(data.same_number_this_term).toHaveLength(2);
    expect(data.offered_in_other_terms).toEqual([{ term: '202720', term_name: 'Spring 2026-2027', status: 'current' }]);
  });

  it('search_courses mentions filters when they are why nothing matched', async () => {
    const { data } = await call('search_courses', { term: 'Fall 2026-2027', query: 'EECE 503G', days: ['Monday'] });
    expect(data.note).toBe('No course in Fall 2026-2027 matches "EECE 503G" with these filters.');
    expect(data.same_number_this_term).toBeUndefined();
  });

  it('get_course_info lists same-number courses offered when the course itself is not', async () => {
    const { isError, data } = await call('get_course_info', { course: 'EECE 503Z' });
    expect(isError).toBe(false);
    expect(data.offered).toEqual([]);
    expect(data.offered_note).toBe('No sections in Spring 2026-2027 or Fall 2026-2027.');
    const fall = data.same_number_offered.find((t: { term: string }) => t.term === '202710');
    expect(fall.courses.map((c: { course: string }) => c.course)).toEqual(['EECE 503G', 'EECE 503I']);
  });

  it('a lecture and its lab count as the same number', async () => {
    const { data } = await call('get_sections', { term: 'Spring 2026-2027', course: 'EECE 321' });
    expect(data.offered).toBe(false);
    expect(data.offered_in_other_terms).toEqual([{ term: '202710', term_name: 'Fall 2026-2027', status: 'current' }]);
  });
});
