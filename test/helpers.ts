import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { CatalogSnapshot, Term } from '../src/domain/types.js';

export const RAW_DIR = join(import.meta.dirname, '..', 'fixtures', 'aub', 'raw', '202710');
export const raw = (name: string) => readFileSync(join(RAW_DIR, name), 'utf8');

export function loadFixture(): { terms: Term[]; snapshot: CatalogSnapshot } {
  return JSON.parse(readFileSync(join(import.meta.dirname, '..', 'fixtures', 'aub', '202710.json'), 'utf8'));
}

export function loadResisFixture(name: 'aub-202720' | 'lau-202710'): { terms: Term[]; snapshot: CatalogSnapshot } {
  return JSON.parse(readFileSync(join(import.meta.dirname, '..', 'fixtures', 'resis', `${name}.json`), 'utf8'));
}

export const resisRaw = (name: string) => JSON.parse(readFileSync(join(import.meta.dirname, '..', 'fixtures', 'resis', 'raw', name), 'utf8'));
