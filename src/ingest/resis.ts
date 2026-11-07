import type { Db } from '../data/db.js';
import { replaceTermSnapshot } from '../data/postgres.js';
import type { CatalogSnapshot, Term } from '../domain/types.js';
import { ResisApiError, type ResisSource } from '../sources/resis/client.js';
import { resisToSnapshot, type ResisInstitution } from '../sources/resis/parse.js';

export interface ResisIngestOptions {
  institutions: ResisInstitution[];
  /** Explicit term codes; default: the newest `termsPerUni` semesters of each university. */
  terms?: string[];
  termsPerUni?: number;
  /** Replace even if the new data is much smaller than what is stored. */
  force?: boolean;
  log?: (msg: string) => void;
}

export interface ResisIngestResult {
  institution: ResisInstitution;
  term: string;
  status: 'updated' | 'up-to-date' | 'refused-shrink' | 'empty' | 'error';
  error?: string;
  sections?: number;
  previousSections?: number;
  skippedSections?: number;
}

/** Where snapshots go: Postgres in production, an in-memory sink for dry runs. */
export interface SnapshotStore {
  current(institution: ResisInstitution, code: string): Promise<{ fetchedAt: string | null; sections: number }>;
  save(snapshot: CatalogSnapshot, terms: Term[]): Promise<void>;
}

export function postgresSnapshotStore(db: Db): SnapshotStore {
  return {
    async current(institution, code) {
      const [row] = await db.query<{ fetched_at: Date | null; n: number }>(
        `select t.fetched_at, (select count(*)::int from planner.sections s where s.institution = t.institution and s.term_code = t.code) as n
         from planner.terms t where t.institution = $1 and t.code = $2`,
        [institution, code],
      );
      return { fetchedAt: row?.fetched_at ? new Date(row.fetched_at).toISOString() : null, sections: row?.n ?? 0 };
    },
    save: (snapshot, terms) => replaceTermSnapshot(db, snapshot, terms),
  };
}

/**
 * Sync the newest Resis semesters. Uses each semester's `lastUpdate` (as René
 * suggested) so the full semester is only downloaded when it has changed.
 */
export async function ingestResis(source: ResisSource, store: SnapshotStore, opts: ResisIngestOptions): Promise<ResisIngestResult[]> {
  const log = opts.log ?? (() => undefined);
  const results: ResisIngestResult[] = [];
  for (const institution of opts.institutions) {
    const semesters = await source.semesters(institution);
    const terms: Term[] = semesters.map((s) => ({ code: s.code, name: s.name, viewOnly: null }));
    const wanted = opts.terms?.length
      ? semesters.filter((s) => opts.terms!.includes(s.code))
      : [...semesters].sort((a, b) => b.code.localeCompare(a.code)).slice(0, opts.termsPerUni ?? 2);
    for (const sem of wanted) {
      const cur = await store.current(institution, sem.code);
      // Compare as instants: stored values come back as "...25.000Z", Resis's as "...25Z".
      if (cur.fetchedAt && Date.parse(cur.fetchedAt) >= Date.parse(sem.lastUpdate)) {
        log(`${institution} ${sem.code} ${sem.name}: up to date (${sem.lastUpdate})`);
        results.push({ institution, term: sem.code, status: 'up-to-date', sections: cur.sections });
        continue;
      }
      let data: unknown;
      try {
        data = await source.semester(institution, sem.code);
      } catch (e) {
        // A bad key stops everything; any other failure only skips this term.
        if (e instanceof ResisApiError && /API key/.test(e.message)) throw e;
        const error = e instanceof Error ? e.message : String(e);
        log(`${institution} ${sem.code}: ${error}; keeping stored data`);
        results.push({ institution, term: sem.code, status: 'error', error, previousSections: cur.sections });
        continue;
      }
      const { snapshot, skipped } = resisToSnapshot({
        institution,
        term: { code: sem.code, name: sem.name, viewOnly: null },
        lastUpdate: sem.lastUpdate,
        data,
      });
      const n = snapshot.sections.length;
      if (n === 0) {
        log(`${institution} ${sem.code}: Resis returned no sections; keeping stored data`);
        results.push({ institution, term: sem.code, status: 'empty', sections: 0, previousSections: cur.sections });
        continue;
      }
      if (!opts.force && cur.sections > 0 && n < cur.sections * 0.5) {
        log(`${institution} ${sem.code}: refusing to replace ${cur.sections} sections with ${n} (use --force if this is expected)`);
        results.push({ institution, term: sem.code, status: 'refused-shrink', sections: n, previousSections: cur.sections });
        continue;
      }
      await store.save(snapshot, terms);
      log(`${institution} ${sem.code} ${sem.name}: ${n} sections, ${snapshot.linkRules.length} link rules${skipped ? `, ${skipped} malformed skipped` : ''}`);
      results.push({ institution, term: sem.code, status: 'updated', sections: n, previousSections: cur.sections, skippedSections: skipped });
    }
  }
  return results;
}
