/**
 * Catalog ingestion.
 *
 * Resis read-only API (the planned data source):
 *   npm run ingest -- --source resis [--uni AUB,LAU] [--terms 202720,202710] [--past 6] [--force]
 *   npm run ingest -- --source resis --from-dir <dir with saved responses> [--out snapshots.json]
 *
 * Banner (built, kept off; see README "Data source and terms"):
 *   npm run ingest -- --source banner --term 202720 [--subjects EECE,MATH] [--seats] [--out snapshot.json]
 *
 * Bundled fixtures into Postgres:
 *   npm run ingest -- --from-fixture
 *
 * Writes go to INGEST_DATABASE_URL (the planner_ingest role), or DATABASE_URL.
 */
import { writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { loadConfig } from '../src/config.js';
import { createPgDb } from '../src/data/db.js';
import { replaceTermSnapshot } from '../src/data/postgres.js';
import { BUNDLED_FIXTURES } from '../src/data/fixtures.js';
import type { CatalogSnapshot, Term } from '../src/domain/types.js';
import { ingestBannerTerm } from '../src/ingest/banner.js';
import { BannerClient } from '../src/sources/banner/client.js';
import { ResisClient, ResisFileSource, type ResisSource } from '../src/sources/resis/client.js';
import type { ResisInstitution } from '../src/sources/resis/parse.js';
import { ingestResis, postgresSnapshotStore, type SnapshotStore } from '../src/ingest/resis.js';

const { values } = parseArgs({
  options: {
    source: { type: 'string', default: 'banner' },
    uni: { type: 'string', default: 'AUB,LAU' },
    terms: { type: 'string' },
    'from-dir': { type: 'string' },
    force: { type: 'boolean', default: false },
    past: { type: 'string' },
    term: { type: 'string' },
    subjects: { type: 'string' },
    seats: { type: 'boolean', default: false },
    out: { type: 'string' },
    'from-fixture': { type: 'boolean', default: false },
  },
});

const config = loadConfig();
const dbUrl = process.env.INGEST_DATABASE_URL ?? config.DATABASE_URL;

if (values.source === 'resis' && !values['from-fixture']) {
  const institutions = values.uni!.split(',').map((s) => s.trim().toUpperCase()) as ResisInstitution[];
  if (!institutions.every((i) => i === 'AUB' || i === 'LAU')) throw new Error('--uni must list AUB and/or LAU');
  let source: ResisSource;
  if (values['from-dir']) {
    source = new ResisFileSource(values['from-dir']);
  } else {
    if (!config.RESIS_INGEST_ENABLED) {
      console.error('Resis ingestion is disabled (RESIS_INGEST_ENABLED=false).');
      process.exit(2);
    }
    source = new ResisClient({ baseUrl: config.RESIS_API_URL, apiKey: config.RESIS_API_KEY ?? '', minDelayMs: config.RESIS_MIN_DELAY_MS });
  }
  const saved: { terms: Term[]; snapshot: CatalogSnapshot }[] = [];
  const db = values.out ? null : dbUrl ? await createPgDb(dbUrl, undefined, { queryTimeoutMs: 600_000 }) : null;
  if (!values.out && !db) {
    console.error('Set INGEST_DATABASE_URL (or DATABASE_URL) or pass --out');
    process.exit(2);
  }
  const store: SnapshotStore = db
    ? postgresSnapshotStore(db)
    : { current: async () => ({ fetchedAt: null, sections: 0 }), save: async (snapshot, terms) => void saved.push({ snapshot, terms }) };
  const results = await ingestResis(source, store, {
    institutions,
    terms: values.terms?.split(',').map((s) => s.trim()),
    termsPerUni: config.RESIS_TERMS_PER_UNI,
    pastTermsPerUni: values.past !== undefined ? Number(values.past) : config.RESIS_PAST_TERMS_PER_UNI,
    force: values.force,
    log: console.log,
  });
  console.log(`${source.requests} Resis request(s); ${results.filter((r) => r.status === 'updated').length} term(s) updated`);
  if (values.out) writeFileSync(values.out, JSON.stringify(saved, null, 1));
  await db?.close?.();
  process.exit(results.some((r) => r.status === 'refused-shrink' || r.status === 'error') ? 1 : 0);
}

let results: { terms: Term[]; snapshot: CatalogSnapshot }[];

if (values['from-fixture']) {
  results = BUNDLED_FIXTURES;
} else {
  if (values.source !== 'banner') {
    console.error('--source must be "resis" or "banner"');
    process.exit(2);
  }
  if (!config.BANNER_INGEST_ENABLED) {
    console.error('Banner ingestion is disabled (BANNER_INGEST_ENABLED=false). See README "Data source and terms".');
    process.exit(2);
  }
  if (!values.term || !/^\d{6}$/.test(values.term)) {
    console.error('--term <6-digit Banner term code> is required');
    process.exit(2);
  }
  const override = process.env.BANNER_ROBOTS_OVERRIDE || undefined;
  if (override) console.log(`robots.txt override in effect: ${override}`);
  const client = new BannerClient({
    baseUrl: config.BANNER_BASE_URL,
    userAgent: config.BANNER_USER_AGENT,
    minDelayMs: config.BANNER_MIN_DELAY_MS,
    robotsOverride: override,
  });
  results = [
    await ingestBannerTerm(client, {
      termCode: values.term,
      subjects: values.subjects?.split(',').map((s) => s.trim().toUpperCase()),
      withSeats: values.seats,
      log: console.log,
    }),
  ];
  console.log(`${client.requests} HTTP requests`);
}

for (const { snapshot } of results)
  console.log(`${snapshot.institution} ${snapshot.term.name}: ${snapshot.courses.length} courses, ${snapshot.sections.length} sections`);
if (values.out) {
  writeFileSync(values.out, JSON.stringify(results.length === 1 ? results[0] : results, null, 1));
  console.log(`wrote ${values.out}`);
} else {
  // Use the ingestion role's connection string here, not the app's.
  if (!dbUrl) {
    console.error('Set INGEST_DATABASE_URL (or DATABASE_URL) or pass --out');
    process.exit(2);
  }
  const db = await createPgDb(dbUrl, undefined, { queryTimeoutMs: 600_000 });
  for (const { snapshot, terms } of results) await replaceTermSnapshot(db, snapshot, terms);
  await db.close?.();
  console.log('saved to Postgres');
}
