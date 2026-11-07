/** Shared pieces of the catalogue crawlers and builds (AUB and LAU). */
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import type { CatalogueData } from '../../src/catalogue/types.js';

export const UA = 'LebanonCoursePlannerBot/0.1 (+https://lebanon-course-planner.vercel.app; student timetable planner)';
export const SUMMARY_FILE = '.cache/catalogue-summary.md';

export const arg = (name: string, fallback: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1]! : fallback;
};

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Minimal robots.txt: rules for "User-agent: *" (and ours), with * and $ wildcards. */
export async function loadRobots(origin: string): Promise<(pathAndQuery: string) => boolean> {
  const res = await fetch(`${origin}/robots.txt`, { headers: { 'user-agent': UA } });
  if (res.status === 404) return () => true;
  if (!res.ok) throw new Error(`${origin}/robots.txt: HTTP ${res.status}`);
  const rules: { allow: boolean; re: RegExp; len: number }[] = [];
  let applies = false;
  for (const line of (await res.text()).split(/\r?\n/)) {
    const [k, ...rest] = line.replace(/#.*/, '').split(':');
    const key = k?.trim().toLowerCase();
    const value = rest.join(':').trim();
    if (key === 'user-agent') applies = value === '*' || UA.toLowerCase().startsWith(value.toLowerCase());
    else if (applies && (key === 'disallow' || key === 'allow') && value) {
      const pattern = value.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\\\$$/, '$').replace(/\*/g, '.*');
      rules.push({ allow: key === 'allow', re: new RegExp('^' + pattern), len: value.length });
    }
  }
  return (p) => {
    const hits = rules.filter((r) => r.re.test(p)).sort((a, b) => b.len - a.len);
    return hits.length === 0 || hits[0]!.allow;
  };
}

/**
 * Academic years to try, newest first. Catalogues for the next year appear over the summer, so
 * from July on the next year is tried first. `short` gives "2026-27" (AUB), `long` "2026-2027" (LAU).
 */
export function candidateYears(style: 'short' | 'long', now = new Date()): string[] {
  const y = now.getUTCFullYear();
  const start = now.getUTCMonth() + 1 >= 7 ? y : y - 1;
  return [start + 1, start, start - 1].map((s) => (style === 'short' ? `${s}-${String(s + 1).slice(2)}` : `${s}-${s + 1}`));
}

/** The first candidate year whose catalogue answers 200. */
export async function newestYear(style: 'short' | 'long', urlFor: (year: string) => string): Promise<string> {
  for (const year of candidateYears(style)) {
    const res = await fetch(urlFor(year), { headers: { 'user-agent': UA }, redirect: 'manual' });
    if (res.status === 200) return year;
    await sleep(2000);
  }
  throw new Error(`No published catalogue found among ${candidateYears(style).join(', ')}`);
}

/**
 * Write a dataset and its report only if the content changed (fetchedAt alone does not count), and
 * add a change summary to SUMMARY_FILE for the pull request the scheduled refresh opens.
 */
export function writeDataset(file: string, data: CatalogueData, report: string, warnings: string[] = []): boolean {
  const previous = existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as CatalogueData) : null;
  const comparable = (d: CatalogueData) => JSON.stringify({ ...d, fetchedAt: '' });
  const lines: string[] = [`## ${data.institution} catalogue ${data.year}`, ''];
  let changed = true;
  if (previous && previous.pages?.length && comparable(previous) === comparable(data)) {
    changed = false;
    lines.push('No changes.');
  } else {
    if (previous?.year && previous.year !== data.year) lines.push(`- **New catalogue year:** ${previous.year} → ${data.year}`);
    const prevPages = new Map((previous?.pages ?? []).map((p) => [p.id, JSON.stringify(p)]));
    const nextPages = new Map(data.pages.map((p) => [p.id, JSON.stringify(p)]));
    const added = [...nextPages.keys()].filter((k) => !prevPages.has(k));
    const removed = [...prevPages.keys()].filter((k) => !nextPages.has(k));
    const edited = [...nextPages.keys()].filter((k) => prevPages.has(k) && prevPages.get(k) !== nextPages.get(k));
    const prevCourses = previous?.courses ?? {};
    const courseKeys = new Set([...Object.keys(prevCourses), ...Object.keys(data.courses)]);
    const courseChanges = [...courseKeys].filter((k) => JSON.stringify(prevCourses[k]) !== JSON.stringify(data.courses[k]));
    lines.push(
      `- Program pages: ${data.pages.length} (${added.length} new, ${removed.length} gone, ${edited.length} changed)`,
      `- Course descriptions: ${Object.keys(data.courses).length} (${courseChanges.length} new, gone or changed)`,
    );
    if (added.length) lines.push(`- New pages: ${added.join(', ')}`);
    if (removed.length) lines.push(`- Gone: ${removed.join(', ')}`);
    if (edited.length) lines.push(`- Changed: ${edited.join(', ')}`);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, JSON.stringify(data, null, 1) + '\n');
    writeFileSync(file.replace(/\.json$/, '.report.md'), report);
  }
  for (const w of warnings) lines.push(`- ⚠️ ${w}`);
  mkdirSync(dirname(SUMMARY_FILE), { recursive: true });
  appendFileSync(SUMMARY_FILE, lines.join('\n') + '\n\n');
  console.log(lines.join('\n'));
  return changed;
}
