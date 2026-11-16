import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { describe, expect, it } from 'vitest';
import { BUNDLED_CATALOGUE } from '../src/catalogue/bundled.js';
import { extractCourseRefs, matchesPattern } from '../src/catalogue/codes.js';
import { type DepartmentItem, NOT_A_LIST, aubPath, departmentSections, documentText, sameProgramName, siteOf, siteSubject, titleFromFileName } from '../src/catalogue/depts.js';
import { blocksToSections, htmlToBlocks } from '../src/catalogue/html.js';
import { mainContent, parseLauCourses } from '../src/catalogue/lau.js';
import { headerCodes, parseCourseDescriptions } from '../src/catalogue/pdf.js';
import { candidateYears } from '../scripts/catalogue/common.js';
import { CatalogueStore, coreName, initials } from '../src/catalogue/store.js';
import type { CatalogueData, CataloguePage } from '../src/catalogue/types.js';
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

  it('reads levels and "numbered N or above" as patterns, but not placements', () => {
    expect(extractCourseRefs('3 credits of EECE 300 or 400 level courses')).toEqual({ courses: [], excluded: [], patterns: ['EECE 3xx', 'EECE 4xx'] });
    expect(extractCourseRefs('6 credits of EECE with a number equal to, or greater than, 300 (except EECE 312)')).toEqual({
      courses: [],
      excluded: ['EECE 312'],
      patterns: ['EECE 300+'],
    });
    expect(extractCourseRefs('CMPS elective numbered 214 or above (except CMPS 260), BIOL 251').patterns).toEqual(['CMPS 214+']);
    expect(extractCourseRefs('to be chosen from CMPS courses above 214').patterns).toEqual(['CMPS 215+']);
    expect(extractCourseRefs('any 300- or 400-level HIST course').patterns).toEqual(['HIST 3xx', 'HIST 4xx']);
    expect(extractCourseRefs('skills which placed them in ENGL 203 or above').patterns).toEqual([]);
    expect(matchesPattern('EECE 338', 'EECE 300+')).toBe(true);
    expect(matchesPattern('EECE 299', 'EECE 300+')).toBe(false);
    expect(matchesPattern('EECE 798', 'EECE 300+')).toBe(false); // theses and research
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

describe('elective lists inside requirements', () => {
  it('links "from the list of X" to that list on the page, and keeps "numbered N or above"', () => {
    const html =
      '<h3>BE in Example Engineering</h3><h4>Program Requirements</h4><ul>' +
      '<li>Focus Area Electives: Four courses from the list of Example Focus Area courses with at least two from one area.</li>' +
      '<li>EECE Electives: 6 credits of EECE with a number equal to, or greater than, 300 (except EECE 312)</li></ul>' +
      '<h4>List of Example Focus Area Courses</h4><ul><li>Area 1: EECE 338, EECE 430</li></ul>';
    const { sections } = blocksToSections('msfea-x', htmlToBlocks(html));
    expect(sections.find((s) => s.heading === 'Focus Area Electives')).toMatchObject({ kind: 'electives', context: 'BE in Example Engineering', courses: ['EECE 338', 'EECE 430'] });
    expect(sections.find((s) => s.heading === 'EECE Electives')).toMatchObject({ kind: 'electives', patterns: ['EECE 300+'], excluded: ['EECE 312'] });
    expect(sections.map((s) => s.id)).toEqual(sections.map((_, i) => `msfea-x#${i + 1}`));
  });

  it('gives a list printed inside the requirements its own electives section', () => {
    const html =
      '<h3>BS in Computer Science</h3><h4>Program Requirements</h4><ul><li>Core: CMPS 201, CMPS 202</li><li>Technical Electives: CMPS 272, 276, 277</li><li>Free electives: 6 credits</li></ul>';
    const { sections } = blocksToSections('fas-dcs', htmlToBlocks(html));
    const lists = sections.filter((s) => s.kind === 'electives');
    expect(lists).toHaveLength(1);
    expect(lists[0]).toMatchObject({ heading: 'Technical Electives', context: 'BS in Computer Science', courses: ['CMPS 272', 'CMPS 276', 'CMPS 277'] });
    expect(sections.find((s) => s.kind === 'requirements')!.courses).toContain('CMPS 272');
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

  it('drops a following heading that pdftotext glued onto the description', () => {
    const [c] = parseCourseDescriptions('ENHL 245 Environmental Economics 3 cr.\nThe cost of pollution. Prerequisite: ENHL 220.\nModes of Analysis', 'FHS');
    expect(c!.description).toBe('The cost of pollution. Prerequisite: ENHL 220.');
    // As GitHub's runner extracts it: one word per line, without the line of zero-width spaces.
    const [d] = parseCourseDescriptions('ENHL 245 Environmental Economics 3 cr.\nThe cost of pollution. Prerequisite:\nENHL 220.\nModes\nof\nAnalysis', 'FHS');
    expect(d!.description).toBe('The cost of pollution. Prerequisite: ENHL 220.');
    // A description that simply wraps is left alone.
    const [w] = parseCourseDescriptions('ENHL 246 Water 3 cr.\nStudents study water and\nits uses', 'FHS');
    expect(w!.description).toBe('Students study water and its uses');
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

  it("knows a department's own subjects, to list its courses first", () => {
    expect(store.primarySubjects('msfea-dece')[0]).toBe('EECE');
    expect(store.primarySubjects('fas-dcs')[0]).toBe('CMPS');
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
    catalogues: { AUB: new CatalogueStore(BUNDLED_CATALOGUE) },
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

  it('finds the CSE major, taken from the 2025-26 catalogue and labelled so', async () => {
    // AUB's 2026-27 catalogue has no CSE page; the 2025-26 one is kept for it (scripts/catalogue/earlier-pages.ts).
    const { data } = await call('find_programs', { query: 'CSE' });
    const top = data.matches[0];
    expect(top.program).toBe('Bachelor of Engineering (BE) Major: Computer Science and Engineering');
    expect(top.catalogue_year).toBe('2025-26');
    expect(top.catalogue_note).toMatch(/current catalogue has no page for this program/);
    // CCE and ECE still come from the 2026-27 catalogue, with no year label.
    const cce = (await call('find_programs', { query: 'CCE' })).data.matches[0];
    expect(cce.program).toMatch(/Computer and Communications Engineering/);
    expect(cce.catalogue_year).toBeUndefined();
  });

  it("answers CSE focus-area questions: EECE 503F is a Systems and Networks course", async () => {
    const req = await call('get_program_requirements', { program: 'CSE', kind: 'track' });
    expect(req.data.catalogue_year).toBe('2025-26');
    const areas = req.data.sections.find((s: any) => /CSE Focus Areas/.test(s.heading));
    expect(areas.text).toMatch(/Systems and Networks \(3 courses, 9 credits\):[^\n]*EECE 503F/);
    expect(areas.courses).toContain('EECE 503F');

    const info = await call('get_course_info', { course: 'EECE 503F' });
    const listed = info.data.listed_in.find((l: any) => /CSE Focus Areas/.test(l.list));
    expect(listed).toMatchObject({ program: 'Bachelor of Engineering (BE) Major: Computer Science and Engineering', kind: 'track', catalogue_year: '2025-26' });
    expect(info.data.listed_in_note).toMatch(/earlier catalogue/);

    const offered = await call('search_courses', { term: '202720', counts_for: { program: 'CSE', kind: 'track' } });
    expect(offered.data.counts_for.catalogue).toBe('AUB Undergraduate Catalogue 2025–26');
    expect(offered.data.counts_for.catalogue_year).toBe('2025-26');
  });

  it('keeps only the CSE parts of the 2025-26 page, not that year\'s CCE and ECE', () => {
    const page = BUNDLED_CATALOGUE.pages.find((p) => p.catalogueYear)!;
    expect(page.id).toBe('msfea-diem');
    expect(page.programs).toEqual(['Bachelor of Engineering (BE) Major: Computer Science and Engineering']);
    expect(page.sections.every((s) => s.context === page.programs[0])).toBe(true);
    expect(page.sections.some((s) => /CCE Focus Area|ECE Focus Area|ECE Restricted/.test(s.heading))).toBe(false);
    expect(BUNDLED_CATALOGUE.pages.filter((p) => p.catalogueYear)).toHaveLength(1);
  });

  it('says in get_sections which programs a course counts toward', async () => {
    const { data } = await call('get_sections', { term: '202720', course: 'EECE 230' });
    expect(data.counts_toward.lists.some((l: any) => /Computer and Communications Engineering/.test(l.program))).toBe(true);
    expect(data.counts_toward.note).toMatch(/get_course_info/);
  });

  it('points a search for "technical elective" to counts_for', async () => {
    const { data } = await call('search_courses', { term: '202720', query: 'technical elective' });
    expect(data.results).toEqual([]);
    expect(data.hint).toMatch(/counts_for/);
  });

  it('applies a list\'s exclusions to level patterns', async () => {
    const catalog = MemoryCatalog.fromFixtures(BUNDLED_FIXTURES);
    const keys = async (f: Record<string, unknown>) => (await catalog.searchCourses('AUB', '202720', '', f)).map((h) => h.course.key);
    expect(await keys({ onlyPatterns: ['EECE 2xx'] })).toContain('EECE 230');
    expect(await keys({ onlyPatterns: ['EECE 2xx'], excludeCourses: ['EECE 230'] })).not.toContain('EECE 230');
  });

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
    expect(data.counts_for.offered_this_term).toBe(1);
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

describe('LAU catalogue pages', () => {
  const courseHtml = `
    <h1>Computer Science Courses</h1>
    <h3>CSC243 Introduction to Object-Oriented Programming</h3>
    <h4>[3–0, 3 cr.]</h4>
    <p>This course introduces the fundamental concepts of programming.</p>
    <h3>CSC243B Introduction to Object-Oriented Programming Lab</h3>
    <h4>[1–3, 1 cr.]</h4>
    <p>Hands-on project and assignment-based course.</p>
    <p><em>Corequisite: CSC243 Introduction to Object-Oriented Programming.</em></p>
    <h3>CSC245 Objects and Data Abstraction</h3>
    <h4>[3–0, 3 cr.]</h4>
    <p>Data abstraction and object-oriented design.</p>
    <p><em>Prerequisite: CSC243 Introduction to Object-Oriented Programming and CSC243B Introduction to Object-Oriented Programming Lab.</em></p>`;

  it('reads course entries: code, title, credits, description and prerequisites', () => {
    const byCode = Object.fromEntries(parseLauCourses(courseHtml).map((c) => [c.code, c]));
    expect(Object.keys(byCode)).toEqual(['CSC 243', 'CSC 243B', 'CSC 245']);
    expect(byCode['CSC 243']).toMatchObject({ title: 'Introduction to Object-Oriented Programming', credits: '3', faculty: 'LAU' });
    expect(byCode['CSC 243B']).toMatchObject({ credits: '1', corequisites: 'CSC243 Introduction to Object-Oriented Programming' });
    expect(byCode['CSC 245']!.prerequisites).toMatch(/^CSC243 Introduction/);
  });

  it('parses a program page with the page title as the program, skipping the study plan', () => {
    const html = `
      <h2>Mission</h2><p>To educate.</p>
      <h3>Major core requirements (35 credits)</h3>
      <ul><li><a href="/2026-2027/courses/csc243.php">CSC243</a> Introduction to Object Oriented Programming (3 cr.)</li>
          <li><a href="/2026-2027/courses/csc245.php">CSC245</a> Objects and Data Abstraction (3 cr.)</li></ul>
      <h3>Area 1: Artificial Intelligence and Data Science</h3><ul><li>CSC461 Machine Learning (3 cr.)</li></ul>
      <h3>Open Technical CS Elective (6 credits)</h3><p>Any CSC course numbered 300 or above.</p>
      <h3>Liberal Arts and Science Requirements (6 credits)</h3><ul><li>ENG202 Advanced Academic English (3 cr.)</li></ul>
      <h2>Recommended Study Plan</h2><h3>Year One</h3><p><strong>Fall (16 credits)</strong></p><ul><li>CSC243</li></ul>`;
    const { sections, programs } = blocksToSections('bs-computer-science', htmlToBlocks(html), undefined, { program: 'Bachelor of Science in Computer Science' });
    expect(programs).toEqual(['Bachelor of Science in Computer Science']);
    expect(sections.map((s) => [s.kind, s.heading])).toEqual([
      ['requirements', 'Major core requirements (35 credits)'],
      ['track', 'Area 1: Artificial Intelligence and Data Science'],
      ['electives', 'Open Technical CS Elective (6 credits)'],
      ['general-education', 'Liberal Arts and Science Requirements (6 credits)'],
    ]);
    expect(sections[0]!.courses).toEqual(['CSC 243', 'CSC 245']);
    expect(sections.every((s) => s.context === 'Bachelor of Science in Computer Science')).toBe(true);
  });

  it('takes the main content and title, without navigation', () => {
    const { title, html } = mainContent(
      `<html><head><title>BS Computer Science | Academic Catalog | LAU</title></head><body><nav><a href="/x">Menu</a></nav>
       <main><h1>Bachelor of Science in Computer Science</h1><p>${'The program text. '.repeat(20)}</p></main><footer>Contact</footer></body></html>`,
    );
    expect(title).toBe('Bachelor of Science in Computer Science');
    expect(html).toContain('The program text.');
    expect(html).not.toContain('Menu');
  });
});

describe('catalogue refresh', () => {
  it('tries next year first from July, when new catalogues come out', () => {
    expect(candidateYears('short', new Date('2026-11-07T00:00:00Z'))).toEqual(['2027-28', '2026-27', '2025-26']);
    expect(candidateYears('long', new Date('2027-03-01T00:00:00Z'))).toEqual(['2027-2028', '2026-2027', '2025-2026']);
    expect(candidateYears('short', new Date('2027-07-15T00:00:00Z'))[0]).toBe('2028-29');
  });
});

describe('department websites', () => {
  // pdftotext -layout output of the department's "Approved-Science-Electives-List.pdf" (abridged).
  const layout = [
    'The Natural Science Elective courses approved by our',
    'program:',
    '',
    'BIOL 201       General Biology I                                4 cr.',
    'CHEM 212       Organic Chemistry II                             3 cr.',
    'PHYS 210       Introductory Physics II                          3 cr.',
    '(optional PHYS 210L 1 cr.)',
    'PHYS 211       Electricity and Magnetism                        3 cr.',
    '',
    '',
    '',
    '     American University of Beirut',
    '     PO Box 11-0236, Riad El Solh, Beirut 1107 2020, Lebanon',
    '     T +961 1 35 00 00 – Ext 3403 | chen@aub.edu.lb',
    '     aub.edu.lb/MSFEA',
  ].join('\n');

  it('reads list documents as rows, without the letterhead', () => {
    const text = documentText(layout);
    expect(text).toContain('BIOL 201 | General Biology I | 4 cr.');
    expect(text).not.toMatch(/PO Box|Riad El Solh|aub\.edu\.lb/);
    expect(titleFromFileName('Approved-Science-Electives-List.pdf')).toBe('Approved Science Electives List');
    expect(titleFromFileName('BS%20CHEN%20Curriculum2026.pdf')).toBe('BS CHEN Curriculum2026');
    expect(NOT_A_LIST.test('CHEN BE Flow Chart')).toBe(true);
    expect(NOT_A_LIST.test('Approved Science Electives List')).toBe(false);
  });

  it('reads undergraduate department and program sites only', () => {
    expect(siteOf('/msfea/cpe/CHEN-BS-BE/Pages/default.aspx')).toMatchObject({ web: '/msfea/cpe/CHEN-BS-BE', depth: 2 });
    expect(siteOf('/msfea/Pages/Entrepreneurship-Track.aspx')).toMatchObject({ web: '/msfea', depth: 0 });
    expect(siteOf('/msfea/me/MECH-ME/Pages/default.aspx')).toBeNull();
    expect(siteOf('/msfea/cpe/CHEN-ME-MS/Pages/default.aspx')).toBeNull();
    expect(siteOf('/msfea/news/Pages/default.aspx')).toBeNull();
    expect(siteOf('/Registrar/catalogue2026-27/ug/Pages/default.aspx')).toBeNull();
    expect(aubPath('https://aub.edu.lb/msfea/cpe/Pages/default.aspx', 'https://www.aub.edu.lb/')).toBe('/msfea/cpe/Pages/default.aspx');
    expect(aubPath('https://example.com/msfea/Pages/default.aspx', 'https://www.aub.edu.lb/')).toBeNull();
  });

  const page: CataloguePage = {
    id: 'msfea-bwbdceae',
    title: 'Baha and Walid Bassatne Department of Chemical Engineering and Advanced Energy',
    faculty: 'MSFEA',
    url: 'https://www.aub.edu.lb/Registrar/catalogue2026-27/ug/Pages/msfea-bwbdceae.aspx',
    programs: ['Bachelor of Engineering (BE) Major: Chemical Engineering', 'Bachelor of Science (BS) Major: Chemical Engineering', 'Minor in Chemical Engineering'],
    sections: [
      {
        id: 'msfea-bwbdceae#1',
        heading: 'Program Requirements',
        context: 'Bachelor of Engineering (BE) Major: Chemical Engineering',
        kind: 'requirements',
        text: '- Sciences: CHEM 204, CHEM 207, CHEM 219, and 6 credits of science electives (From the Approved List)',
        ...extractCourseRefs('CHEM 204, CHEM 207, CHEM 219'),
      },
      {
        id: 'msfea-bwbdceae#2',
        heading: 'Program Requirements',
        context: 'Bachelor of Science (BS) Major: Chemical Engineering',
        kind: 'requirements',
        text: '- Sciences: CHEM 204, CHEM 207, CHEM 219',
        ...extractCourseRefs('CHEM 204, CHEM 207, CHEM 219'),
      },
    ],
  };
  const item = (over: Partial<DepartmentItem>): DepartmentItem => ({
    id: 'msfea-cpe-chen-bs-be/doc/approved-science-electives-list',
    web: '/msfea/cpe/CHEN-BS-BE',
    siteTitle: "Bachelor's Degrees in Chemical Engineering (BS, BE)",
    kind: 'document',
    title: 'Approved Science Electives List',
    url: 'https://www.aub.edu.lb/msfea/cpe/CHEN-BS-BE/Documents/Approved-Science-Electives-List.pdf',
    text: documentText(layout),
    ...over,
  });

  it('files a department list under the degree whose requirements refer to it', () => {
    const { added, skipped } = departmentSections([page], [item({})]);
    expect(skipped).toEqual([]);
    expect(added).toHaveLength(1);
    expect(added[0]!.page).toBe('msfea-bwbdceae');
    expect(added[0]!.section).toMatchObject({
      heading: 'Approved Science Electives List (department website)',
      context: 'Bachelor of Engineering (BE) Major: Chemical Engineering',
      kind: 'electives',
      courses: ['BIOL 201', 'CHEM 212', 'PHYS 210', 'PHYS 210L', 'PHYS 211'],
      source: 'https://www.aub.edu.lb/msfea/cpe/CHEN-BS-BE/Documents/Approved-Science-Electives-List.pdf',
    });
    expect(siteSubject("Bachelor's Degrees in Chemical Engineering (BS, BE)")).toBe('Chemical Engineering');
  });

  it('matches program names the way departments write them', () => {
    expect(sameProgramName('Minor in Aquatic and Environmental Sciences', 'Minor in Environmental and aquatic sciences')).toBe(true);
    expect(sameProgramName('Track in Control and Robotics', 'Concentration in Control and Robotics')).toBe(true);
    expect(sameProgramName('Integrated Product Design Minor', 'Minor in Integrated Product Design')).toBe(true);
    expect(sameProgramName('Minor in Literature', 'Minor in English Literature', 'Department of English')).toBe(true);
    expect(sameProgramName('Minor in Biomedical Engineering', 'Minor in Biomedical Engineering Design (18 Credits)', 'Maroun Semaan Faculty of Engineering and Architecture')).toBe(false);
    expect(sameProgramName('Minor in Literature', 'Minor in English Literature')).toBe(false);
  });

  it('files a minor under the minor of that name', () => {
    const { added } = departmentSections([page], [item({ id: 'minor', kind: 'page', title: 'Minor in Chemical Engineering', text: 'CHEN 311, CHEN 314 and CHEN 351' })]);
    expect(added[0]!.section).toMatchObject({ kind: 'minor', context: 'Minor in Chemical Engineering', courses: ['CHEN 311', 'CHEN 314', 'CHEN 351'] });
  });

  it('skips lists the catalogue already has, rules and unknown sites', () => {
    const { added, skipped } = departmentSections(
      [page],
      [
        item({ id: 'dup', title: 'Science Electives', text: 'CHEM 204, CHEM 207 and CHEM 219' }),
        item({ id: 'rules', title: 'Graduation Requirements', text: 'CHEN 201 and CHEN 214' }),
        item({ id: 'other', web: '/msfea/xyz', siteTitle: 'Underwater Basket Weaving', text: 'BIOL 201, BIOL 210' }),
      ],
    );
    expect(added).toEqual([]);
    expect(skipped.map((s) => s.item)).toEqual(['dup', 'rules', 'other']);
    expect(skipped[0]!.reason).toMatch(/already in the catalogue/);
  });
});

describe('Chemical Engineering science electives (bundled data)', () => {
  const CCE = 'Bachelor of Engineering (BE) Major: Computer and Communications Engineering';
  const cceLists = (course: string) =>
    new CatalogueStore(BUNDLED_CATALOGUE)
      .listedIn(course)
      .filter((x) => x.section.context === CCE)
      .map((x) => x.section.heading);

  it('counts EECE 338 for CCE: focus areas, EECE electives, undergraduate and pre-approved electives', () => {
    expect(cceLists('EECE 338')).toEqual(expect.arrayContaining(['CCE Focus Area Electives', 'EECE Electives', 'Undergraduate Elective', 'Pre-Approved Electives']));
    // "EECE electives (except EECE 312)", but EECE 312 is still an "undergraduate elective (EECE 3xx)".
    expect(cceLists('EECE 312')).toContain('Undergraduate Elective');
    expect(cceLists('EECE 312')).not.toContain('EECE Electives');
    expect(new CatalogueStore(BUNDLED_CATALOGUE).countsFor('CCE', 'electives')!.excluded).not.toContain('EECE 312');
  });

  const store = new CatalogueStore(BUNDLED_CATALOGUE);

  it("uses the department's approved list", () => {
    expect(store.findPrograms('ChE', 1)[0]!.program).toMatch(/Chemical Engineering/);
    expect(store.findPrograms('CE', 1)[0]!.program).toMatch(/Civil Engineering/);
    const che = store.countsFor('ChE', 'electives', 'science')!;
    expect(che.program).toBe('Bachelor of Engineering (BE) Major: Chemical Engineering');
    expect(che.courses).toEqual(expect.arrayContaining(['BIOL 201', 'BIOL 210', 'BIOL 250', 'CHEM 209', 'CHEM 212', 'GEOL 201', 'GEOL 205', 'PHYS 210', 'PHYS 211', 'PHYS 212']));
    expect(che.sections[0]!.source).toMatch(/\/msfea\/cpe\/CHEN-BS-BE\/Documents\/Approved-Science-Electives-List\.pdf$/);
    expect(che.sections.some((s) => s.editorial)).toBe(false);
  });
});

/** A catalogue whose only electives section is one of our notes (a list the university does not publish). */
const NOTE_CATALOGUE: CatalogueData = {
  ...BUNDLED_CATALOGUE,
  pages: [
    {
      id: 'msfea-example',
      title: 'Department of Example Engineering',
      faculty: 'MSFEA',
      url: 'https://www.aub.edu.lb/Registrar/catalogue2026-27/ug/Pages/msfea-example.aspx',
      programs: ['Bachelor of Engineering (BE) Major: Example Engineering'],
      sections: [
        {
          id: 'msfea-example#1',
          heading: 'Science electives: approved list not published',
          context: 'Bachelor of Engineering (BE) Major: Example Engineering',
          kind: 'electives',
          text: 'Note from Lebanon Course Planner, not catalogue wording.',
          courses: [],
          excluded: [],
          patterns: [],
          editorial: true,
        },
      ],
    },
  ],
};

describe('catalogue tools: notes and universities without a catalogue', () => {
  const config = loadConfig({ NODE_ENV: 'test', PUBLIC_BASE_URL: 'https://planner.test' } as NodeJS.ProcessEnv);
  const app = createApp({
    config: { ...config, RATE_LIMIT_PER_MINUTE_IP: 1000 },
    catalog: MemoryCatalog.fromFixtures(BUNDLED_FIXTURES),
    rateLimiter: new MemoryRateLimiter(),
    catalogues: { AUB: new CatalogueStore(NOTE_CATALOGUE) },
  });
  const call = async (name: string, args: Record<string, unknown>) => {
    const client = new Client({ name: 'test', version: '1.0.0' });
    await client.connect(new StreamableHTTPClientTransport(new URL('https://planner.test/mcp'), { fetch: async (url, init) => app.fetch(new Request(url, init)) }));
    const r = await client.callTool({ name, arguments: args });
    return { isError: r.isError, data: r.structuredContent as Record<string, any>, text: (r.content as { text: string }[])[0]!.text };
  };

  it('says when a program\'s list names no courses, and why', async () => {
    const r = await call('search_courses', { term: '202720', query: '', counts_for: { program: 'Example Engineering', kind: 'electives' } });
    expect(r.isError).toBe(true);
    expect(r.data.lists[0].heading).toMatch(/approved list not published/);
    expect(r.data.lists[0].editorial).toBe(true);
  });

  it('marks our notes as editorial in program requirements', async () => {
    const r = await call('get_program_requirements', { program: 'example engineering', kind: 'electives' });
    expect(r.data.sections[0].editorial).toMatch(/not catalogue wording/);
  });

  it('explains that LAU\'s catalogue is not loaded yet', async () => {
    const r = await call('find_programs', { query: 'computer science', institution: 'LAU' });
    expect(r.isError).toBe(true);
    expect(r.text).toMatch(/LAU's catalogue is not loaded yet/);
  });
});
