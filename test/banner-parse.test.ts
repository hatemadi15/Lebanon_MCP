import { describe, expect, it } from 'vitest';
import { parseSectionDetail, parseSectionListing, parseSubjects, parseTerms } from '../src/sources/banner/parse.js';
import { parseClock, parseDays, parseTimeRange, parseUserTime } from '../src/domain/time.js';
import { inferLinkRules } from '../src/domain/catalog.js';
import { raw } from './helpers.js';

describe('time parsing', () => {
  it('parses Banner clock times including noon and midnight edge cases', () => {
    expect(parseClock('8:00 am')).toBe(480);
    expect(parseClock('12:30 pm')).toBe(750);
    expect(parseClock('12:00 am')).toBe(0);
    expect(parseClock('3:45 pm')).toBe(945);
    expect(parseClock('TBA')).toBeNull();
    expect(parseTimeRange('2:00 pm - 3:45 pm')).toEqual([840, 945]);
    expect(parseTimeRange('TBA')).toEqual([null, null]);
  });
  it('parses day strings and user times', () => {
    expect(parseDays('MWF')).toEqual(['M', 'W', 'F']);
    expect(parseDays('TR')).toEqual(['T', 'R']);
    expect(parseDays(' ')).toEqual([]);
    expect(parseUserTime('09:30')).toBe(570);
    expect(parseUserTime('9am')).toBe(540);
    expect(parseUserTime('5:15 pm')).toBe(1035);
    expect(parseUserTime('25:00')).toBeNull();
  });
});

describe('Banner term and subject lists', () => {
  it('lists terms with codes and view-only flags', () => {
    const terms = parseTerms(raw('terms.html'));
    expect(terms.length).toBeGreaterThan(20);
    expect(terms).toContainEqual({ code: '202710', name: 'Fall 2026-2027', viewOnly: false });
    expect(terms).toContainEqual({ code: '202720', name: 'Spring 2026-2027', viewOnly: true });
  });
  it('lists subjects for a term', () => {
    const subjects = parseSubjects(raw('search-form.html'));
    expect(subjects.length).toBeGreaterThan(50);
    expect(subjects).toContainEqual({ code: 'EECE', name: expect.any(String) });
  });
});

describe('Banner section listing', () => {
  it('parses a section with an embedded lab meeting (EECE 230)', () => {
    const secs = parseSectionListing(raw('listing-EECE-230.html'), '202710');
    expect(secs).toHaveLength(11);
    const s = secs.find((x) => x.crn === '11341')!;
    expect(s).toMatchObject({
      id: '202710:11341',
      courseKey: 'EECE 230',
      section: '1',
      credits: 3,
      campus: 'Main Campus',
      instructionalMethod: 'Active Learning',
      attributes: ['Quantitative Thought', 'Quantitative Reasoning'],
    });
    expect(s.meetings).toHaveLength(2);
    expect(s.meetings[0]).toMatchObject({ days: ['M', 'W', 'F'], start: 540, end: 590, scheduleType: 'Lecture', startDate: '2026-08-31', endDate: '2026-12-18' });
    expect(s.meetings[1]).toMatchObject({ days: ['M'], start: 840, end: 945, scheduleType: 'Lab', instructors: [] });
    expect(s.instructors).toEqual(['Louay Bazzi']);
  });

  it('parses separate lecture and recitation CRNs (MATH 201)', () => {
    const secs = parseSectionListing(raw('listing-MATH-201.html'), '202710');
    const lectures = secs.filter((s) => s.scheduleType === 'Lecture');
    const recs = secs.filter((s) => s.scheduleType === 'Recitation');
    expect(lectures.length).toBe(12);
    expect(recs.length).toBe(36);
    expect(recs.every((r) => r.credits === 0)).toBe(true);
    expect(lectures.every((l) => l.credits === 3)).toBe(true);
  });

  it('never extracts e-mail addresses', () => {
    const secs = parseSectionListing(raw('listing-MATH-201.html'), '202710');
    expect(JSON.stringify(secs)).not.toMatch(/@/);
  });

  it('infers lecture+recitation link rules, and none for single-CRN courses', () => {
    const secs = ['listing-MATH-201.html', 'listing-EECE-230.html', 'listing-ECON-212.html'].flatMap((f) =>
      parseSectionListing(raw(f), '202710'),
    );
    const rules = inferLinkRules(secs);
    expect(rules.map((r) => r.courseKey)).toEqual(['ECON 212', 'MATH 201']);
    expect(rules[0]).toMatchObject({ components: ['Primary', 'Recitation'], basis: 'inferred' });
  });
});

describe('Banner section detail', () => {
  it('parses seats (including over-enrolment) and restrictions', () => {
    const d = parseSectionDetail(raw('detail-11341.html'));
    expect(d.seats).toEqual({ capacity: 18, enrolled: 20, remaining: -2, waitlistCapacity: 0, waitlistEnrolled: 0 });
    expect(d.restrictions).toHaveLength(2);
    expect(d.restrictions[0]).toMatch(/^Must be enrolled in one of the following Fields of Study/);
  });
});
