/**
 * Cut a small, reviewable test fixture out of full Resis sample responses.
 *
 *   npx tsx scripts/trim-resis-sample.ts --in <dir with aub_courses.json, aub_semesters.json, lau_...>
 *
 * Writes fixtures/resis/raw/*.json. Only the listed courses are kept so the
 * repository does not carry a full copy of Resis's data.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';

const KEEP: Record<'aub' | 'lau', string[]> = {
  // Example request courses, lecture+lab/recitation pairs (BIOL 200, CHEM 101L), a section with
  // many duplicate lab rows (MECH 421), a one-sided link (CMPS 208) and links to missing CRNs (CMPS 214).
  aub: ['EECE 230', 'MATH 201', 'ECON 212', 'CHEM 101L', 'BIOL 200', 'MECH 421', 'CMPS 208', 'CMPS 214', 'ENGL 206', 'PHYS 211'],
  // Lecture + 0-credit lab courses split across Beirut and Byblos with no explicit links.
  lau: ['BIO 101', 'CHM 101', 'ENG 202', 'CSC 245', 'MTH 207', 'ECO 201'],
};

const { values } = parseArgs({ options: { in: { type: 'string' } } });
if (!values.in) throw new Error('--in <dir> is required');
const out = join(import.meta.dirname, '..', 'fixtures', 'resis', 'raw');
mkdirSync(out, { recursive: true });

for (const uni of ['aub', 'lau'] as const) {
  const semesters = JSON.parse(readFileSync(join(values.in, `${uni}_semesters.json`), 'utf8')) as { semesterID: number; semesterName: string }[];
  const data = JSON.parse(readFileSync(join(values.in, `${uni}_courses.json`), 'utf8'));
  const sem = semesters.find((s) => s.semesterName === data.semester);
  if (!sem) throw new Error(`${uni}: semester "${data.semester}" not in semester list`);
  const courses = Object.fromEntries(
    Object.entries(data.courses as Record<string, { subject: string; num: string }>).filter(([, c]) => KEEP[uni].includes(`${c.subject} ${c.num}`)),
  );
  const subjects = new Set(Object.values(courses).map((c) => c.subject));
  const trimmed = { ...data, subjects: Object.fromEntries(Object.entries(data.subjects).filter(([k]) => subjects.has(k))), courses };
  writeFileSync(join(out, `${uni}_semesters.json`), JSON.stringify(semesters, null, 1) + '\n');
  writeFileSync(join(out, `${uni}_${sem.semesterID}.json`), JSON.stringify(trimmed, null, 1) + '\n');
  console.log(`${uni}: kept ${Object.keys(courses).length} sections of ${KEEP[uni].length} courses (term ${sem.semesterID})`);
}
