import { describe, expect, it } from 'vitest';
import { findConflicts, isConflictFree, unscheduledMeetings } from '../src/scheduler/conflicts.js';
import { computeMetrics, generateSchedules, normalizeCourseKey, scoreMetrics } from '../src/scheduler/generate.js';
import type { Section } from '../src/domain/types.js';
import { loadFixture } from './helpers.js';

const { snapshot } = loadFixture();
const byCrn = (crn: string) => snapshot.sections.find((s) => s.crn === crn)!;
const sec = (course: string, section: string) => snapshot.sections.find((s) => s.courseKey === course && s.section === section)!;
const base = { sections: snapshot.sections, linkRules: snapshot.linkRules };
const ALL3 = ['EECE 230', 'MATH 201', 'ECON 212'];
const allSections = (o: { courses: { sections: Section[] }[] }) => o.courses.flatMap((c) => c.sections);

describe('conflict detection', () => {
  it('detects no conflict between back-to-back classes', () => {
    // EECE 230-1 MWF 09:00-09:50, MATH 201-L1 MWF 10:00-10:50
    expect(findConflicts([sec('EECE 230', '1'), sec('MATH 201', 'L1')])).toEqual([]);
  });

  it('detects lecture overlaps on every shared day', () => {
    const c = findConflicts([sec('EECE 230', '1'), sec('EECE 230', '2')]);
    expect(c.map((x) => x.day).sort()).toEqual(['F', 'M', 'M', 'W']); // MWF lecture + Monday lab
  });

  it('detects a conflict with a lab meeting embedded in the same CRN', () => {
    // EECE 230-1 lab: Mon 14:00-15:45. MATH 201-E22: Mon 14:00-14:50.
    const c = findConflicts([sec('EECE 230', '1'), sec('MATH 201', 'E22')]);
    expect(c).toEqual([{ a: '202710:11341', b: sec('MATH 201', 'E22').id, day: 'M', start: 840, end: 890 }]);
  });

  it('ignores TBA meetings for conflicts but reports them', () => {
    const tba: Section = { ...sec('ECON 212', 'L1'), id: 'x:1', crn: '1', meetings: [{ ...sec('ECON 212', 'L1').meetings[0]!, start: null, end: null }] };
    expect(isConflictFree([tba, sec('ECON 212', 'L1')])).toBe(true);
    expect(unscheduledMeetings([tba])).toEqual([{ sectionId: 'x:1', scheduleType: 'Lecture' }]);
  });

  it('does not flag meetings whose date ranges do not overlap', () => {
    const a = sec('ECON 212', 'L1');
    const early: Section = { ...a, id: 'x:2', crn: '2', meetings: a.meetings.map((m) => ({ ...m, startDate: '2026-08-31', endDate: '2026-10-15' })) };
    const late: Section = { ...a, id: 'x:3', crn: '3', meetings: a.meetings.map((m) => ({ ...m, startDate: '2026-10-20', endDate: '2026-12-18' })) };
    expect(isConflictFree([early, late])).toBe(true);
  });
});

describe('generateSchedules', () => {
  it('returns conflict-free schedules with one bundle per required course', () => {
    const r = generateSchedules({ ...base, requiredCourses: ALL3, limit: 10 });
    expect(r.options.length).toBe(10);
    expect(r.truncated).toBe(false);
    for (const o of r.options) {
      expect(isConflictFree(allSections(o))).toBe(true);
      expect(o.courses.map((c) => c.courseKey).sort()).toEqual([...ALL3].sort());
    }
  });

  it('always pairs a lecture with exactly one recitation for linked courses', () => {
    const r = generateSchedules({ ...base, requiredCourses: ['MATH 201', 'ECON 212'], limit: 20 });
    for (const o of r.options)
      for (const c of o.courses) {
        const types = c.sections.map((s) => s.scheduleType).sort();
        expect(types).toEqual(['Lecture', 'Recitation']);
      }
    expect(r.notes.join(' ')).toMatch(/does not publish which ones go together/);
  });

  it('does not treat a section with no published times as an ideal pick', () => {
    // ECON 212 with one section that lists no meetings at all, like ENGL 206 section 18 in Spring 2026-2027.
    const econ = snapshot.sections.filter((s) => s.courseKey === 'ECON 212');
    const ghost: Section = { ...econ[0]!, id: 'x:ghost', crn: '99999', section: '99', meetings: [] };
    const r = generateSchedules({ sections: [...snapshot.sections, ghost], linkRules: snapshot.linkRules, requiredCourses: ['EECE 230', 'ECON 212'], limit: 5 });
    const top = allSections(r.options[0]!);
    expect(top.map((s) => s.crn)).not.toContain('99999');
    const withGhost = r.options.find((o) => allSections(o).some((s) => s.crn === '99999'));
    if (withGhost) expect(withGhost.summary).toMatch(/1 section\(s\) with no published times/);
    expect(computeMetrics([ghost]).unscheduledSections).toBe(1);
    expect(scoreMetrics(computeMetrics([ghost]))).toBeLessThan(scoreMetrics(computeMetrics([])));
  });

  it('does not count online sections without meetings as unscheduled', () => {
    const econ = snapshot.sections.find((s) => s.courseKey === 'ECON 212')!;
    const online: Section = { ...econ, id: 'x:online', crn: '99998', campus: 'Online', meetings: [] };
    expect(computeMetrics([online]).unscheduledSections).toBe(0);
  });

  it('keeps single-CRN lab courses as one section', () => {
    const r = generateSchedules({ ...base, requiredCourses: ['EECE 230'] });
    for (const o of r.options) expect(o.courses[0]!.sections).toHaveLength(1);
  });

  it('respects avoided days, earliest start and latest end', () => {
    const r = generateSchedules({
      ...base,
      requiredCourses: ALL3,
      constraints: { avoidDays: ['F'], earliestStart: 9 * 60, latestEnd: 16 * 60 },
      limit: 20,
    });
    expect(r.options.length).toBeGreaterThan(0);
    for (const o of r.options)
      for (const s of allSections(o))
        for (const m of s.meetings) {
          expect(m.days).not.toContain('F');
          if (m.start !== null) expect(m.start).toBeGreaterThanOrEqual(540);
          if (m.end !== null) expect(m.end).toBeLessThanOrEqual(960);
        }
  });

  it('excludes avoided instructors and favours preferred ones', () => {
    const avoid = generateSchedules({ ...base, requiredCourses: ['ECON 212'], constraints: { avoidedInstructors: ['Ramzi Karam'] }, limit: 20 });
    for (const o of avoid.options) for (const s of allSections(o)) expect(s.instructors).not.toContain('Ramzi Karam');

    const pref = generateSchedules({ ...base, requiredCourses: ['MATH 201'], constraints: { preferredInstructors: ['tlas'] } });
    expect(pref.options[0]!.courses[0]!.sections.find((s) => s.scheduleType === 'Lecture')!.instructors).toContain('Tamer Tlas');
  });

  it('enforces max days on campus and max gap', () => {
    const r = generateSchedules({ ...base, requiredCourses: ALL3, constraints: { maxDaysOnCampus: 4, maxGapMinutes: 60 }, limit: 20 });
    expect(r.options.length).toBeGreaterThan(0);
    for (const o of r.options) {
      expect(o.metrics.daysOnCampus.length).toBeLessThanOrEqual(4);
      expect(o.metrics.longestGapMinutes).toBeLessThanOrEqual(60);
    }
  });

  it('can exclude sections known to be full (CRN 11341 is over-enrolled)', () => {
    const r = generateSchedules({ ...base, requiredCourses: ['EECE 230'], constraints: { onlyOpenSeats: true }, limit: 20 });
    expect(r.options.flatMap(allSections).map((s) => s.crn)).not.toContain('11341');
  });

  it('explains infeasible requests instead of failing silently', () => {
    const r = generateSchedules({ ...base, requiredCourses: ['MATH 201', 'HIST 999'], constraints: { earliestStart: 18 * 60 } });
    expect(r.options).toEqual([]);
    expect(r.diagnostics.join("\n")).toMatch(/MATH 201: no lecture\/main section satisfies your constraints \(excluded: 48 starts too early\)/);
    expect(r.diagnostics.join('\n')).toMatch(/HIST 999: no sections found/);
  });

  it('adds a course around fixed sections (the "5th course" case)', () => {
    const fixed = [byCrn('11341')];
    const r = generateSchedules({ ...base, requiredCourses: [], fixedSections: fixed, chooseFrom: { courses: ['MATH 201', 'ECON 212', 'EECE 230'], count: 1 }, limit: 10 });
    expect(r.options.length).toBeGreaterThan(0);
    for (const o of r.options) {
      expect(o.courses[0]!.sections[0]!.crn).toBe('11341');
      expect(o.courses).toHaveLength(2);
      expect(o.courses[1]!.courseKey).not.toBe('EECE 230'); // already taken via the fixed section
      expect(isConflictFree(allSections(o))).toBe(true);
    }
  });

  it('is deterministic and reports tradeoffs between options', () => {
    const a = generateSchedules({ ...base, requiredCourses: ALL3 });
    const b = generateSchedules({ ...base, requiredCourses: [...ALL3].reverse() });
    expect(a.options.map((o) => allSections(o).map((s) => s.crn).sort())).toEqual(b.options.map((o) => allSections(o).map((s) => s.crn).sort()));
    expect(a.options.map((o) => o.score)).toEqual([...a.options.map((o) => o.score)].sort((x, y) => y - x));
    expect(a.options[0]!.summary).toMatch(/day/);
  });

  it('collapses interchangeable section choices into alternatives', () => {
    const r = generateSchedules({ ...base, requiredCourses: ['MATH 201'] });
    expect(r.options.some((o) => o.alternativeCount > 0)).toBe(true);
  });

  it('normalises course keys', () => {
    expect(normalizeCourseKey('eece230')).toBe('EECE 230');
    expect(normalizeCourseKey(' math-201 ')).toBe('MATH 201');
  });

  it('scores fewer days and smaller gaps higher', () => {
    const compact = computeMetrics([sec('EECE 230', '1'), sec('MATH 201', 'L1')]);
    const spread = computeMetrics([sec('EECE 230', '1'), sec('MATH 201', 'L12')]);
    expect(scoreMetrics(compact)).toBeGreaterThan(scoreMetrics(spread));
  });
});
