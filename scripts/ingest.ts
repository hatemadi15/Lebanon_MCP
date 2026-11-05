/**
 * Per-term catalog ingestion.
 *
 *   npm run ingest -- --term 202720 [--subjects EECE,MATH] [--seats] [--out snapshot.json]
 *   npm run ingest -- --from-fixture            # load the bundled fixture into Postgres
 *
 * Live Banner access is OFF unless BANNER_INGEST_ENABLED=true, and the client
 * refuses robots.txt-disallowed paths unless BANNER_ROBOTS_OVERRIDE records
 * the university's written permission. See README "Data source and terms".
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { loadConfig } from '../src/config.js';
import { createPgDb } from '../src/data/db.js';
import { replaceTermSnapshot } from '../src/data/postgres.js';
import type { CatalogSnapshot, Term } from '../src/domain/types.js';
import { ingestBannerTerm } from '../src/ingest/banner.js';
import { BannerClient } from '../src/sources/banner/client.js';

const { values } = parseArgs({
  options: {
    term: { type: 'string' },
    subjects: { type: 'string' },
    seats: { type: 'boolean', default: false },
    out: { type: 'string' },
    'from-fixture': { type: 'boolean', default: false },
  },
});

const config = loadConfig();
let result: { terms: Term[]; snapshot: CatalogSnapshot };

if (values['from-fixture']) {
  result = JSON.parse(readFileSync(new URL('../fixtures/aub/202710.json', import.meta.url), 'utf8'));
} else {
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
  result = await ingestBannerTerm(client, {
    termCode: values.term,
    subjects: values.subjects?.split(',').map((s) => s.trim().toUpperCase()),
    withSeats: values.seats,
    log: console.log,
  });
  console.log(`${client.requests} HTTP requests`);
}

const { snapshot, terms } = result;
console.log(`${snapshot.term.name}: ${snapshot.courses.length} courses, ${snapshot.sections.length} sections`);
if (values.out) {
  writeFileSync(values.out, JSON.stringify({ terms, snapshot }, null, 1));
  console.log(`wrote ${values.out}`);
} else {
  // Use the ingestion role's connection string here, not the app's.
  const url = process.env.INGEST_DATABASE_URL ?? config.DATABASE_URL;
  if (!url) {
    console.error('Set INGEST_DATABASE_URL (or DATABASE_URL) or pass --out');
    process.exit(2);
  }
  const db = await createPgDb(url);
  await replaceTermSnapshot(db, snapshot, terms);
  await db.close?.();
  console.log('saved to Postgres');
}
