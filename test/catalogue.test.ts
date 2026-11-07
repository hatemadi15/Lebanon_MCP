import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { describe, expect, it } from 'vitest';
import { BUNDLED_CATALOGUE } from '../src/catalogue/bundled.js';
import { extractCourseRefs, matchesPattern } from '../src/catalogue/codes.js';
import { blocksToSections, htmlToBlocks } from '../src/catalogue/html.js';
import { headerCodes, parseCourseDescriptions } from '../src/catalogue/pdf.js';
import { CatalogueStore, coreName, initials } from '../src/catalogue/store.js';
import { loadConfig } from '../src/config.js';
import { BUNDLED_FIXTURES } from '../src/data/fixtures.js';
import { MemoryCatalog } from '../src/data/memory.js';
import { createApp } from '../src/http/app.js';
import { MemoryRateLimiter } from '../src/security/rate-limit.js';

describe('course references in catalogue prose', () => {
  it('expands AUB shorthand lists, slashes, cross-listings and short ranges', () => {
    expect(extractCourseRefs('CHEN 314, 490, 590').courses).toEqual(['CHEN 314', 'CHEN 490', 'CHEN 590']);
    expect(extractCourseRefs('MATH 201, MATH 218/219, STAT 230').courses).toEqual(['MATH 201', 'MATH 218', 'MATH 219', 'STAT 230']);
    expect(extractCourseRefs('BMEN: 600, 602. CHEN: 531, 798A').courses).toEqual(['BMEN 600', 'BMEN 602', 'CHEN 531', 'CHEN 798A']);
    expect(extractCourseRefs('MATH/STAT 234').courses).toEqual(['MATH 234', 'STAT 234']);
    expect(extractCourseRefs('SOAN 240–242').courses).toEqual(['SOAN 240', 'SOAN 241', 'SOAN 242']);
    expect(extractCourseRefs('BIOL 201, 202, 244. 246').courses).toEqual(['BIOL 201', 'BIOL 202', 'BIOL 244', 'BIOL 246']);
  });

  it('does not read credit counts or years as course numbers', () => {
    expect(extractCourseRefs('MECH 525. Students need 150 credits in 2026.').courses).toEqual(['MECH 525']);
  });

  it('scopes "except" to its sentence, or to its brackets', () => {
    const a = extractCourseRefs('All graduate level (ENMG) courses except ENMG 601, 604, and 632');
    expect(a.excluded).toEqual(['ENMG 601', 'ENMG 604', 'ENMG 632']);
    const b = extractCourseRefs('CMPS elective numbered 214 or above (except CMPS 260 and CMPS 269), BIOL 251, ECON 214.');
    expect(b.excluded).toEqual(['CMPS 260', 'CMPS 269']);
    expect(b.courses).toEqual(['BIOL 251', 'ECON 214']);
  });

  it('keeps level patterns', () => {
    const r = extractCourseRefs('Any EECE 4xx or 5XX course');
    expect(r.patterns).toEqual(['EECE 4xx', 'EECE 5xx']);
    expect(matchesPattern('EECE 412', 'EECE 4xx')).toBe(true);
    expect(matchesPattern('EECE 512', 'EECE 4xx')).toBe(false);
  });
});

describe('catalogue page sections', () => {
  const html = `
    <h4>Bachelor of Engineering (BE) Major: Mechanical Engineering</h4><p>Overview of the program.</p>
    <h4>Program Requirements</h4>
    <ul><li><strong>ME Core Courses:</strong> MECH 201, MECH 230</li>
        <li><strong>Technical Electives:</strong> Four courses with at least three from the selected ME track.</li></ul>
    <h4>Curriculum for BE in Mechanical Engineering</h4><table><tr><td>Term I</td><td>MATH 201</td></tr></table>
    <h4>List of Pre-Approved Technical Electives</h4>
    <p><strong>Electives Within Major:</strong></p><ul><li>ENST 300</li><li>VIPP 201A, 202A</li></ul>
    <h4>Minor in Applied Energy</h4><p>Open to all MSFEA students.</p>
    <h4>Minor Requirements</h4><ul><li>MECH 671, or EECE 675</li></ul>
    <h4>Mission</h4><p>To educate.</p>`;

  it('keeps requirements, electives and minors, and skips study plans and mission text', () => {
    const { sections, programs } = blocksToSections('msfea-dme', htmlToBlocks(html));
    expect(programs).toEqual(['Bachelor of Engineering (BE) Major: Mechanical Engineering', 'Minor in Applied Energy']);
    expect(sections.map((s) => [s.kind, s.heading])).toEqual([
      ['requirements', 'Bachelor of Engineering (BE) Major: Mechanical Engineering'],
      ['requirements', 'Program Requirements'],
      ['electives', 'List of Pre-Approved Technical Electives'],
      ['minor', 'Minor in Applied Energy'],
      ['minor', 'Minor Requirements'],
    ]);
    const te = sections.find((s) => s.kind === 'electives')!;
    expect(te.text).toBe('Electives Within Major:\n- ENST 300\n- VIPP 201A, 202A');
    expect(te.courses).toEqual(['ENST 300', 'VIPP 201A', 'VIPP 202A']);
    expect(sections.find((s) => s.heading === 'Minor Requirements')!.context).toBe('Minor in Applied Energy');
  });
});

describe('course descriptions from the faculty PDFs', () => {
  const text = [
    'CMPS 202 Data Structures 3.3; 3 cr.',
    'Algorithm design with an emphasis on abstract data types. Prerequisite: a minimum grade of C+ in CMPS 201.',
    'Students cannot receive credit for both CMPS 202 and',
    '',
    '67',
    '',
    'Faculty of Arts and Sciences (FAS) 2026-27',
    '',
    'EECE 330. Every term.',
    'ECON 214 and ECON 217. Annually.',
    'ARAB 211/212 Survey of Arabic Grammar 3.0; 3 cr. (each)',
    'A year-long course on Arabic morphology and grammar.',
    'EECE 312L Circuits and Electronics Lab 1 cr.',
    'Lab course. Pre/corequisite: EECE 312.',
  ].join('\n');

  it('reads headers, joins page breaks and finds prerequisites', () => {
    const courses = parseCourseDescriptions(text, 'FAS');
    const byCode = Object.fromEntries(courses.map((c) => [c.code, c]));
    expect(Object.keys(byCode).sort()).toEqual(['ARAB 211', 'ARAB 212', 'CMPS 202', 'EECE 312L']);
    expect(byCode['CMPS 202']).toMatchObject({ title: 'Data Structures', credits: '3', prerequisites: 'a minimum grade of C+ in CMPS 201' });
    expect(byCode['CMPS 202']!.description).not.toMatch(/Faculty of Arts|67/);
    expect(byCode['ARAB 212']!.title).toBe('Survey of Arabic Grammar');
    expect(byCode['EECE 312L']).toMatchObject({ prerequisites: 'EECE 312', corequisites: 'EECE 312' });
  });

  it('splits cross-listed headers', () => {
    expect(headerCodes('MATH/STAT 234')).toEqual(['MATH 234', 'STAT 234']);
    expect(headerCodes('CMPS 251/MATH 251')).toEqual(['CMPS 251', 'MATH 251']);
    expect(headerCodes('ARAB 211/212')).toEqual(['ARAB 211', 'ARAB 212']);
  });
});

describe('bundled AUB 2026-27 catalogue', () => {
  const store = new CatalogueStore(BUNDLED_CATALOGUE);

  it('covers every faculty with programs and course descriptions', () => {
    expect(store.meta.year).toBe('2026-27');
    expect(new Set(BUNDLED_CATALOGUE.pages.map((p) => p.faculty))).toEqual(new Set(['FAS', 'MSFEA', 'OSB', 'FAFS', 'FHS', 'HSON']));
    expect(Object.keys(BUNDLED_CATALOGUE.courses).length).toBeGreaterThan(1500);
    expect(store.course('CMPS 202')!.prerequisites).toMatch(/CMPS 201/);
    expect(store.course('CHLA 211A')?.code).toBe('CHLA 211'); // lettered variant falls back to the base course
  });

  it('finds programs by abbreviation, name or subject code', () => {
    expect(initials(coreName('Bachelor of Engineering (BE) Major: Computer and Communications Engineering'))).toBe('CCE');
    const top = (q: string) => store.findPrograms(q, 1)[0];
    expect(top('CCE')!.program).toMatch(/Computer and Communications Engineering/);
    expect(top('ME')!.program).toMatch(/Mechanical Engineering/);
    expect(top('CS')!.program).toBe('BS in Computer Science');
    expect(top('minor in data science')!.program).toBe('Minor in Data Science');
    expect(top('EECE')!.page.id).toBe('msfea-dece');
  });

  it("lists a program's own electives, including shared lists that name it", () => {
    const cce = store.countsFor('CCE', 'electives', 'pre-approved')!;
    expect(cce.sections.map((s) => s.heading)).toContain('List of Pre-Approved Electives (CCE and ECE)');
    expect(cce.sections.every((s) => !/Concentration|Minor/.test(s.context ?? ''))).toBe(true);
    expect(cce.courses.length).toBeGreaterThan(100);
  });

  it('knows where a course counts and searches text', () => {
    expect(store.listedIn('CMPS 214').some((x) => x.section.heading === 'Minor in Computer Science')).toBe(true);
    expect(store.search('machine learning', { kind: 'course', limit: 5 }).map((h) => h.course!.code)).toContain('CMPS 261');
  });
});

describe('catalogue tools over MCP', () => {
  const config = loadConfig({ NODE_ENV: 'test', PUBLIC_BASE_URL: 'https://planner.test' } as NodeJS.ProcessEnv);
  const app = createApp({
    config: { ...config, RATE_LIMIT_PER_MINUTE_IP: 1000 },
    catalog: MemoryCatalog.fromFixtures(BUNDLED_FIXTURES),
    rateLimiter: new MemoryRateLimiter(),
    catalogue: new CatalogueStore(BUNDLED_CATALOGUE),
  });
  const connect = async () => {
    const client = new Client({ name: 'test', version: '1.0.0' });
    await client.connect(new StreamableHTTPClientTransport(new URL('https://planner.test/mcp'), { fetch: async (url, init) => app.fetch(new Request(url, init)) }));
    return client;
  };
  const call = async (name: string, args: Record<string, unknown>) => {
    const r = await (await connect()).callTool({ name, arguments: args });
    return { isError: r.isError, data: r.structuredContent as Record<string, any> };
  };

  it('returns requirements with the official text, course codes and an advisor note', async () => {
    const { data } = await call('get_program_requirements', { program: 'CCE', kind: 'electives' });
    expect(data.program).toMatch(/Computer and Communications Engineering/);
    expect(data.sections.map((s: any) => s.heading)).toContain('List of Pre-Approved Electives (CCE and ECE)');
    expect(data.note).toMatch(/confirm with your advisor/);
    expect(data.note).toMatch(/non-technical electives/);
    expect(data.catalogue.notice).toMatch(/American University of Beirut/);
  });

  it('limits a term search to courses that count for a program', async () => {
    const all = await call('search_courses', { term: '202720', query: '', limit: 50 });
    expect(all.data.results.length).toBeGreaterThan(3);
    const { data } = await call('search_courses', { term: '202720', query: '', counts_for: { program: 'Minor in Computer Science', kind: 'minor' } });
    expect(data.results.map((r: any) => r.course)).toEqual(['CMPS 214']);
    expect(data.counts_for.lists).toContain('Minor in Computer Science');
  });

  it('describes a course, where it counts and where it is offered', async () => {
    const { data } = await call('get_course_info', { course: 'cmps 214' });
    expect(data.catalogue.title).toBeTruthy();
    expect(data.listed_in.some((x: any) => x.list === 'Minor in Computer Science')).toBe(true);
    expect(data.offered.map((o: any) => o.term)).toContain('202720');
  });

  it('searches the catalogue and lists GE categories for a term', async () => {
    const s = await call('search_catalogue', { query: 'minor in gaming' });
    expect(s.data.results[0].heading).toBe('Minor in Gaming');
    const attrs = await call('list_course_attributes', { term: '202720' });
    expect(attrs.data.attributes.map((x: any) => x.name)).toContain('Societies and Individuals');
  });
});
