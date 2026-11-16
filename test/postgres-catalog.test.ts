import { describe, expect, it } from 'vitest';
import { loadTermSnapshot, PostgresCatalog, replaceTermSnapshot } from '../src/data/postgres.js';
import { MemoryCatalog } from '../src/data/memory.js';
import { createTestDb } from '../src/data/pglite.js';
import { loadFixture, loadResisFixture } from './helpers.js';

describe('Postgres catalog', () => {
  it('round-trips a snapshot through the normalized schema without loss', async () => {
    const { terms, snapshot } = loadFixture();
    const { as } = await createTestDb();
    await replaceTermSnapshot(as('planner_ingest'), snapshot, terms);
    const back = await loadTermSnapshot(as('planner_app'), 'AUB', '202710');
    expect(back).toEqual({ ...snapshot, fetchedAt: new Date(snapshot.fetchedAt).toISOString() });

    // Re-ingesting replaces rather than duplicates.
    await replaceTermSnapshot(as('planner_ingest'), snapshot, terms);
    const again = await loadTermSnapshot(as('planner_app'), 'AUB', '202710');
    expect(again!.sections).toHaveLength(snapshot.sections.length);
  });

  it('answers the same queries as the fixture catalog', async () => {
    const { terms, snapshot } = loadFixture();
    const { as } = await createTestDb();
    await replaceTermSnapshot(as('planner_ingest'), snapshot, terms);
    const pgCat = new PostgresCatalog(as('planner_app'));
    const mem = MemoryCatalog.fromSnapshot(snapshot, terms);

    const q = async (c: PostgresCatalog | MemoryCatalog) =>
      (await c.searchCourses('AUB', '202710', 'calculus', { days: ['M', 'W', 'F'] })).map((h) => [h.course.key, h.matchingSections.map((s) => s.crn)]);
    expect(await q(pgCat)).toEqual(await q(mem));
    expect((await pgCat.listTerms('AUB')).find((t) => t.code === '202710')!.fetchedAt).toBe(new Date(snapshot.fetchedAt).toISOString());
    expect((await pgCat.listTerms('AUB')).find((t) => t.code === '202720')!.fetchedAt).toBeNull();
  });
});

describe('Postgres catalog with Resis snapshots', () => {
  it('round-trips explicit pairs and unknown registration status, without clobbering Banner flags', async () => {
    const banner = loadFixture();
    const resis = loadResisFixture('aub-202720');
    const { as } = await createTestDb();
    await replaceTermSnapshot(as('planner_ingest'), banner.snapshot, banner.terms);
    await replaceTermSnapshot(as('planner_ingest'), resis.snapshot, resis.terms);
    const back = await loadTermSnapshot(as('planner_app'), 'AUB', '202720');
    expect(back!.linkRules).toEqual(resis.snapshot.linkRules);
    expect(back!.sections).toEqual(resis.snapshot.sections);
    // Banner said Spring is view-only; the Resis term list (no flag) must not erase that.
    expect(back!.term.viewOnly).toBe(true);
  });
});

describe('Postgres catalog: a course across terms', () => {
  it('summarises every loaded term a course ran in, the same as the in-memory catalog', async () => {
    const fall = loadFixture();
    const spring = loadResisFixture('aub-202720');
    const { as } = await createTestDb();
    await replaceTermSnapshot(as('planner_ingest'), fall.snapshot, fall.terms);
    await replaceTermSnapshot(as('planner_ingest'), spring.snapshot, spring.terms);
    const pgCat = new PostgresCatalog(as('planner_app'));
    const mem = MemoryCatalog.fromFixtures([fall, spring]);

    // Courses in both terms, in one, and in neither.
    const inBoth = fall.snapshot.sections.map((s) => s.courseKey).find((k) => spring.snapshot.sections.some((s) => s.courseKey === k));
    const springOnly = spring.snapshot.sections.map((s) => s.courseKey).find((k) => !fall.snapshot.sections.some((s) => s.courseKey === k));
    expect(inBoth && springOnly).toBeTruthy();
    for (const key of [inBoth!, springOnly!, 'ZZZZ 999']) {
      const fromPg = await pgCat.courseOfferings('AUB', key);
      expect(fromPg, key).toEqual(await mem.courseOfferings('AUB', key));
    }
    const both = await pgCat.courseOfferings('AUB', inBoth!);
    expect(both.map((o) => o.termCode)).toEqual(['202720', '202710']);
    expect(both[0]!.sections).toBe(spring.snapshot.sections.filter((s) => s.courseKey === inBoth).length);
  });
});
