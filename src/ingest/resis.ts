import type { Db } from '../data/db.js';
import { replaceTermSnapshot } from '../data/postgres.js';
import type { CatalogSnapshot, Term } from '../domain/types.js';
import { ResisApiError, type ResisSource } from '../sources/resis/client.js';
import { resisToSnapshot, type ResisInstitution, type ResisSemester } from '../sources/resis/parse.js';

export interface ResisIngestOptions {
  institutions: ResisInstitution[];
  /** Explicit term codes; default: the newest `termsPerUni` semesters of each university, then `pastTermsPerUni` older ones. */
  terms?: string[];
  termsPerUni?: number;
  /**
   * Older semesters to keep for history questions (when a course was last offered, who taught it).
   * Each is downloaded once: Resis's lastUpdate for a finished semester no longer changes, so later
   * runs skip it without a request.
   */
  pastTermsPerUni?: number;
  /** Epoch ms after which no past-term download starts; it waits for the next run. Current terms always sync. */
  deadline?: number;
  now?: () => number;
  /** Replace even if the new data is much smaller than what is stored. */
  force?: boolean;
  log?: (msg: string) => void;
}

export interface ResisIngestResult {
  institution: ResisInstitution;
  term: string;
  status: 'updated' | 'up-to-date' | 'refused-shrink' | 'empty' | 'error' | 'deferred';
  /** A past semester, kept for history. */
  past?: true;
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
 * Sync the newest Resis semesters, then older ones kept for history. Uses each semester's
 * `lastUpdate` (as René suggested) so a semester is only downloaded when it has changed.
 */
export async function ingestResis(source: ResisSource, store: SnapshotStore, opts: ResisIngestOptions): Promise<ResisIngestResult[]> {
  const log = opts.log ?? (() => undefined);
  const now = opts.now ?? Date.now;
  const results: ResisIngestResult[] = [];

  const sync = async (institution: ResisInstitution, sem: ResisSemester, terms: Term[], past: boolean): Promise<ResisIngestResult> => {
    const tag = past ? ({ past: true } as const) : {};
    const cur = await store.current(institution, sem.code);
    // Compare as instants: stored values come back as "...25.000Z", Resis's as "...25Z".
    if (cur.fetchedAt && Date.parse(cur.fetchedAt) >= Date.parse(sem.lastUpdate)) {
      log(`${institution} ${sem.code} ${sem.name}: up to date (${sem.lastUpdate})`);
      return { institution, term: sem.code, status: 'up-to-date', sections: cur.sections, ...tag };
    }
    if (past && opts.deadline !== undefined && now() >= opts.deadline) {
      log(`${institution} ${sem.code} ${sem.name}: past term left for the next run (time budget)`);
      return { institution, term: sem.code, status: 'deferred', previousSections: cur.sections, ...tag };
    }
    let data: unknown;
    try {
      data = await source.semester(institution, sem.code);
    } catch (e) {
      // A bad key stops everything; any other failure only skips this term.
      if (e instanceof ResisApiError && /API key/.test(e.message)) throw e;
      const error = e instanceof Error ? e.message : String(e);
      log(`${institution} ${sem.code}: ${error}; keeping stored data`);
      return { institution, term: sem.code, status: 'error', error, previousSections: cur.sections, ...tag };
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
      return { institution, term: sem.code, status: 'empty', sections: 0, previousSections: cur.sections, ...tag };
    }
    if (!opts.force && cur.sections > 0 && n < cur.sections * 0.5) {
      log(`${institution} ${sem.code}: refusing to replace ${cur.sections} sections with ${n} (use --force if this is expected)`);
      return { institution, term: sem.code, status: 'refused-shrink', sections: n, previousSections: cur.sections, ...tag };
    }
    await store.save(snapshot, terms);
    log(`${institution} ${sem.code} ${sem.name}: ${n} sections, ${snapshot.linkRules.length} link rules${skipped ? `, ${skipped} malformed skipped` : ''}${past ? ' (past term)' : ''}`);
    return { institution, term: sem.code, status: 'updated', sections: n, previousSections: cur.sections, skippedSections: skipped, ...tag };
  };

  const pastQueues: { institution: ResisInstitution; terms: Term[]; semesters: ResisSemester[] }[] = [];
  for (const institution of opts.institutions) {
    const semesters = await source.semesters(institution);
    const terms: Term[] = semesters.map((s) => ({ code: s.code, name: s.name, viewOnly: null }));
    const newest = [...semesters].sort((a, b) => b.code.localeCompare(a.code));
    const n = opts.termsPerUni ?? 2;
    const current = opts.terms?.length ? semesters.filter((s) => opts.terms!.includes(s.code)) : newest.slice(0, n);
    const past = opts.terms?.length ? [] : newest.slice(n, n + (opts.pastTermsPerUni ?? 0));
    for (const sem of current) results.push(await sync(institution, sem, terms, false));
    pastQueues.push({ institution, terms, semesters: past });
  }
  // Past terms come after every university's current ones, newest first and alternating between
  // universities, so the time budget never delays current data and a first backfill shares out evenly.
  const rounds = Math.max(0, ...pastQueues.map((q) => q.semesters.length));
  for (let i = 0; i < rounds; i++) {
    for (const q of pastQueues) {
      const sem = q.semesters[i];
      if (sem) results.push(await sync(q.institution, sem, q.terms, true));
    }
  }
  return results;
}
