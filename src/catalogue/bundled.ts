// The catalogue dataset built by scripts/catalogue/build.ts, imported as JSON so serverless bundlers include it.
import aub202627 from '../../fixtures/catalogue/aub-2026-27.json' with { type: 'json' };
import type { CatalogueData } from './types.js';

export const BUNDLED_CATALOGUE = aub202627 as unknown as CatalogueData;
