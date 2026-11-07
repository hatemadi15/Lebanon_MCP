// Catalogue datasets built by scripts/catalogue/build-*.ts, imported as JSON so serverless bundlers include them.
import aub from '../../fixtures/catalogue/aub.json' with { type: 'json' };
import lau from '../../fixtures/catalogue/lau.json' with { type: 'json' };
import type { CatalogueData } from './types.js';

/** The newest AUB undergraduate catalogue that has been crawled (its year is inside). */
export const BUNDLED_CATALOGUE = aub as unknown as CatalogueData;

/** Every university whose catalogue has been loaded (LAU's file stays empty until a crawl succeeds). */
export const BUNDLED_CATALOGUES: Partial<Record<'AUB' | 'LAU', CatalogueData>> = Object.fromEntries(
  [aub, lau].map((d) => d as unknown as CatalogueData).filter((d) => d.pages.length > 0).map((d) => [d.institution, d]),
);
