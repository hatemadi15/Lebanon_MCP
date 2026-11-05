import { describe, expect, it } from 'vitest';
import { loadTermSnapshot, PostgresCatalog, replaceTermSnapshot } from '../src/data/postgres.js';
import { MemoryCatalog } from '../src/data/memory.js';
import { createTestDb } from '../src/data/pglite.js';
import { loadFixture } from './helpers.js';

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
