// Bundled fixture snapshots, imported as JSON modules so serverless bundlers always include them.
import aubFall from '../../fixtures/aub/202710.json' with { type: 'json' };
import aubSpring from '../../fixtures/resis/aub-202720.json' with { type: 'json' };
import lauFall from '../../fixtures/resis/lau-202710.json' with { type: 'json' };
import type { FixtureFile } from './memory.js';

export const BUNDLED_FIXTURES = [aubFall, aubSpring, lauFall] as unknown as FixtureFile[];
