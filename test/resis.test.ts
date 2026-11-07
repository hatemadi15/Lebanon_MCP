import { describe, expect, it } from 'vitest';
import { parseInstructors, parseResisSemesters, resisTimestampToIso, resisToSnapshot } from '../src/sources/resis/parse.js';
import { generateSchedules } from '../src/scheduler/generate.js';
import { checkComponents } from '../src/scheduler/components.js';
import { findConflicts } from '../src/scheduler/conflicts.js';
import type { Section } from '../src/domain/types.js';
import { loadResisFixture, resisRaw } from './helpers.js';

const aub = loadResisFixture('aub-202720').snapshot;
const lau = loadResisFixture('lau-202710').snapshot;
const sec = (snap: typeof aub, course: string, section: string) => snap.sections.find((s) => s.courseKey === course && s.section === section)!;
const crnsOf = (ids: string[]) => ids.map((id) => id.split(':')[1]);
const all = (o: { courses: { sections: Section[] }[] }) => o.courses.flatMap((c) => c.sections);

describe('Resis parsing', () => {
  it('reads semester lists with UTC timestamps', () => {
    const sems = parseResisSemesters(resisRaw('aub_semesters.json'));
    expect(sems[0]).toEqual({ code: '202720', name: 'Spring 2026-2027', lastUpdate: '2026-11-06T18:15:25Z' });
    expect(resisTimestampToIso('2026-11-06 18:15:25')).toBe('2026-11-06T18:15:25Z');
    expect(() => resisTimestampToIso('Nov 06 2026')).toThrow();
  });

  it('maps a section with an embedded lab, seats, restrictions and prerequisites', () => {
    const s = sec(aub, 'EECE 230', '1');
    expect(s).toMatchObject({ crn: '21275', termCode: '202720', scheduleType: 'Multiple Sessions', credits: 3, campus: 'Main Campus', instructors: ['Ibrahim Issa'] });
    expect(s.meetings).toEqual([
      expect.objectContaining({ days: ['M', 'W', 'F'], start: 480, end: 530, scheduleType: 'Lecture', location: 'Bechtel Engineering Building 208' }),
      expect.objectContaining({ days: ['M'], start: 840, end: 945, scheduleType: 'Lab', instructors: [] }),
    ]);
    expect(s.seats).toEqual({ capacity: 18, enrolled: 0, remaining: 18, waitlistCapacity: null, waitlistEnrolled: null });
    expect(s.restrictions[0]).toBe('Must be enrolled in one of the following Fields of Study (Major, Minor, or Concentration): Computer & Communications Eng.; Electrical & Computer Eng\'g');
    expect(sec(aub, 'MATH 201', 'E1').restrictions).toContain('Prerequisites: MATH 102');
  });

  it('parses the live API shape: bare CRN map, ISO timestamps, per-section lastUpdate', () => {
    expect(resisTimestampToIso('2026-11-07T04:45:25+00:00')).toBe('2026-11-07T04:45:25Z');
    expect(resisTimestampToIso('2026-11-07T06:45:25+02:00')).toBe('2026-11-07T04:45:25Z');
    const { snapshot, skipped } = resisToSnapshot({
      institution: 'AUB',
      term: { code: '202720', name: 'Spring 2026-2027', viewOnly: null },
      lastUpdate: '2026-11-07T04:45:25Z',
      data: resisRaw('live_aub_202720.json'),
    });
    expect(skipped).toBe(0);
    expect(snapshot.sections.length).toBeGreaterThan(30);
    expect(snapshot.sections.every((s) => s.updatedAt && /Z$/.test(s.updatedAt))).toBe(true);
    // The live API currently omits "connected", so pairing falls back to the inferred rule.
    expect(snapshot.linkRules.find((r) => r.courseKey === 'MATH 201')).toMatchObject({ basis: 'inferred' });
  });

  it('parses instructor strings', () => {
    expect(parseInstructors('Ibrahim Issa (P), Sara Khaddaj')).toEqual(['Ibrahim Issa', 'Sara Khaddaj']);
    expect(parseInstructors('Maroun Nabih Daccache (El) (P)')).toEqual(['Maroun Nabih Daccache']);
    expect(parseInstructors('TBA')).toEqual([]);
  });

  it('turns "connected" into explicit lecture -> recitation pairs', () => {
    const rule = aub.linkRules.find((r) => r.courseKey === 'MATH 201')!;
    expect(rule.basis).toBe('resis');
    expect(rule.components).toEqual(['Primary', 'Recitation']);
    const l1 = sec(aub, 'MATH 201', 'L1');
    expect(crnsOf(rule.pairs![l1.id]!).map((c) => aub.sections.find((s) => s.crn === c)!.section)).toEqual(['E1', 'E2', 'E3']);
  });

  it('reads one-sided links in both directions and drops links to unknown CRNs', () => {
    const cmps208 = aub.linkRules.find((r) => r.courseKey === 'CMPS 208')!;
    expect(cmps208.pairs![sec(aub, 'CMPS 208', 'L1').id]).toContain(sec(aub, 'CMPS 208', 'B1').id);
    const cmps214 = aub.linkRules.find((r) => r.courseKey === 'CMPS 214')!;
    expect(Object.values(cmps214.pairs!).flat().every((id) => aub.sections.some((s) => s.id === id))).toBe(true);
  });

  it('treats a credit-bearing "Lab Lecture" as the primary component', () => {
    const rule = aub.linkRules.find((r) => r.courseKey === 'CHEM 101L')!;
    expect(rule.components).toEqual(['Primary', 'Lab']);
    expect(rule.pairs![sec(aub, 'CHEM 101L', 'BL1').id]).toHaveLength(2);
  });

  it('skips malformed sections instead of failing', () => {
    const data = resisRaw('aub_202720.json');
    data.courses['99999'] = { crn: 'not-a-crn' };
    const { snapshot, skipped } = resisToSnapshot({ institution: 'AUB', term: { code: '202720', name: 'Spring 2026-2027', viewOnly: null }, lastUpdate: '2026-11-06T18:15:25Z', data });
    expect(skipped).toBe(1);
    expect(snapshot.sections).toHaveLength(aub.sections.length);
  });

  it('keeps LAU courses without links on the inferred rule', () => {
    const rule = lau.linkRules.find((r) => r.courseKey === 'BIO 101')!;
    expect(rule).toMatchObject({ basis: 'inferred', components: ['Primary', 'Lab'] });
    expect(rule.pairs).toBeUndefined();
  });
});

describe('scheduling with Resis data', () => {
  it('only ever pairs a lecture with its own recitations', () => {
    const rules = aub.linkRules;
    const r = generateSchedules({ sections: aub.sections, linkRules: rules, requiredCourses: ['EECE 230', 'MATH 201', 'ECON 212', 'CHEM 101L'], limit: 10 });
    expect(r.options.length).toBeGreaterThan(0);
    for (const o of r.options) {
      expect(findConflicts(all(o))).toEqual([]);
      expect(checkComponents(all(o), rules, aub.sections)).toEqual({ missing: [], mismatched: [] });
    }
    // Explicit pairings need no "confirm the pairing" caveat.
    expect(r.notes.join(' ')).not.toMatch(/does not publish/);
  });

  it('lets a lecture with no links be taken alone', () => {
    const rule = { ...aub.linkRules.find((r) => r.courseKey === 'CMPS 208')!, pairs: {} };
    const r = generateSchedules({ sections: aub.sections, linkRules: [rule], requiredCourses: ['CMPS 208'], limit: 10 });
    expect(r.options.length).toBeGreaterThan(0);
    for (const o of r.options) {
      expect(o.courses[0]!.sections).toHaveLength(1);
      expect(o.courses[0]!.sections[0]!.credits).toBeGreaterThan(0);
    }
  });

  it('never pairs an LAU lecture with a lab on the other campus', () => {
    const r = generateSchedules({ sections: lau.sections, linkRules: lau.linkRules, requiredCourses: ['BIO 101', 'CHM 101'], limit: 10 });
    for (const o of r.options) for (const c of o.courses) expect(new Set(c.sections.map((s) => s.campus)).size).toBe(1);
  });

  it('prefers single-campus schedules and honours a campus constraint', () => {
    const free = generateSchedules({ sections: lau.sections, linkRules: lau.linkRules, requiredCourses: ['BIO 101', 'CHM 101', 'ENG 202'], limit: 3 });
    expect(free.options[0]!.metrics.campuses.length).toBe(1);
    const byblos = generateSchedules({
      sections: lau.sections,
      linkRules: lau.linkRules,
      requiredCourses: ['BIO 101', 'CHM 101', 'ENG 202'],
      constraints: { campuses: ['Byblos'] },
      limit: 5,
    });
    expect(byblos.options.length).toBeGreaterThan(0);
    for (const o of byblos.options) for (const s of all(o)) expect(s.campus).toBe('Byblos');
  });
});

describe('checkComponents', () => {
  it('flags a recitation that belongs to another lecture, and a missing one', () => {
    const rules = aub.linkRules;
    const wrong = checkComponents([sec(aub, 'MATH 201', 'L1'), sec(aub, 'MATH 201', 'E4')], rules, aub.sections);
    expect(wrong.mismatched[0]).toMatch(/MATH 201 E4 \(CRN \d+\) does not go with MATH 201 L1 .*pick one of: E1 \(CRN \d+\), E2/);
    const alone = checkComponents([sec(aub, 'MATH 201', 'L1')], rules, aub.sections);
    expect(alone.missing[0]).toMatch(/MATH 201 L1 \(CRN \d+\) needs one of its recitation sections: E1/);
  });

  it('flags an LAU lab on a different campus from its lecture', () => {
    const beirutLecture = lau.sections.find((s) => s.courseKey === 'BIO 101' && (s.credits ?? 0) > 0 && s.campus === 'Beirut')!;
    const byblosLab = lau.sections.find((s) => s.courseKey === 'BIO 101' && s.credits === 0 && s.campus === 'Byblos')!;
    const r = checkComponents([beirutLecture, byblosLab], lau.linkRules);
    expect(r.mismatched[0]).toMatch(/is on the Byblos campus but .* is on Beirut/);
  });
});

describe('search ranking', () => {
  it('ranks subject and exact-code matches above title and instructor matches', async () => {
    const { searchCatalog } = await import('../src/data/search.js');
    const courses = [
      { key: 'BCH 201', subject: 'BCH', number: '201', title: 'Biochemistry I', credits: 3, attributes: [] },
      { key: 'BIO 101', subject: 'BIO', number: '101', title: 'Intro to Biological Sciences', credits: 4, attributes: [] },
      { key: 'BIO 201', subject: 'BIO', number: '201', title: 'Cell Biology', credits: 3, attributes: [] },
    ];
    const sections = courses.map((c, i) => ({ ...lau.sections[0]!, id: `x:${i}`, crn: String(10000 + i), courseKey: c.key, subject: c.subject, courseNumber: c.number }));
    expect(searchCatalog(courses, sections, 'BIO', {}).map((h) => h.course.key)).toEqual(['BIO 101', 'BIO 201', 'BCH 201']);
    expect(searchCatalog(courses, sections, 'bio 201', {}).map((h) => h.course.key)[0]).toBe('BIO 201');
  });
});
