/**
 * Course descriptions from the text of AUB's faculty catalogue PDFs (pdftotext output).
 * Entries look like:
 *
 *   CMPS 202 Data Structures 3.3; 3 cr.
 *   This course consolidates algorithm design... Prerequisite: a minimum grade of C+ in CMPS 201.
 *
 * The web pages load these descriptions through a /_layouts/ service that robots.txt asks
 * crawlers to avoid; the PDFs are the published, crawlable version.
 */
import type { CatalogueCourse } from './types.js';

const HEADER = /^((?:[A-Z]{3,4}\/)?[A-Z]{3,4}\s?\d{3}[A-Z]?(?:\s?\/\s?(?:[A-Z]{3,4}\s?)?\d{3}[A-Z]?)*)\s+(.+?)\s*(?:(\d+(?:\.\d+)?\s*;\s*)?(\d+(?:\.\d+)?(?:\s*[-–]\s*\d+(?:\.\d+)?)?)\s*cr\.?|(?:variable|var\.)\s+credits?)(?:\s*\([^)]{1,30}\))?\s*$/;
const STARTS_LIKE_HEADER = /^(?:[A-Z]{3,4}\/)?[A-Z]{3,4}\s?\d{3}[A-Z]?\b/;
/** Running headers, footers and page numbers. */
const FURNITURE = /^(?:\d{1,3}|.*\b(?:\([A-Z]{2,6}\)|catalogue)\s+20\d{2}-\d{2}|undergraduate catalogue.*)$/i;

/** "MATH/STAT 234" -> [MATH 234, STAT 234]; "CMPS 251/MATH 251" -> [CMPS 251, MATH 251]. */
export function headerCodes(raw: string): string[] {
  const out: string[] = [];
  const shared = /^([A-Z]{3,4})\/([A-Z]{3,4})\s?(\d{3}[A-Z]?)$/.exec(raw.trim());
  if (shared) return [`${shared[1]} ${shared[3]}`, `${shared[2]} ${shared[3]}`];
  let subject = '';
  for (const part of raw.split('/')) {
    const m = /^\s*(?:([A-Z]{3,4})\s?)?(\d{3}[A-Z]?)\s*$/.exec(part);
    if (!m) continue;
    subject = m[1] ?? subject;
    if (subject) out.push(`${subject} ${m[2]}`);
  }
  return out;
}

export function prerequisiteOf(description: string, kind: 'pre' | 'co'): string | undefined {
  const re =
    kind === 'pre'
      ? /\b(?:Pre-?\s?requisites?|Pre- or co-?\s?requisites?|Pre\/co-?\s?requisites?|Prerequisites? or corequisites?)\s*:\s*(.+?)(?:\.(?=\s+[A-Z])|\.?$)/i
      : /\b(?:Pre- or co-?\s?requisites?|Pre\/co-?\s?requisites?|Co-?\s?requisites?)\s*:\s*(.+?)(?:\.(?=\s+[A-Z])|\.?$)/i;
  return re.exec(description)?.[1]?.trim();
}

export function parseCourseDescriptions(text: string, faculty: string): CatalogueCourse[] {
  // Drop page furniture, then join paragraphs that a page break split mid-sentence.
  const lines = text
    .replace(/\f/g, '\n')
    .split('\n')
    .map((l) => l.replace(/[\u00a0\u200b]/g, ' ').trimEnd())
    .filter((l) => !FURNITURE.test(l.trim()));
  const paragraphs: string[][] = [[]];
  for (const l of lines) {
    if (!l.trim()) {
      if (paragraphs.at(-1)!.length) paragraphs.push([]);
      continue;
    }
    const prev = paragraphs.at(-2);
    const cur = paragraphs.at(-1)!;
    // A paragraph that starts lowercase continues the previous one (page break mid-sentence).
    if (!cur.length && prev?.length && /^[a-z(]/.test(l.trim()) && !/[.:]$/.test(prev.at(-1)!)) {
      paragraphs.pop();
      prev.push(l.trim());
      paragraphs.push([]);
      continue;
    }
    cur.push(l.trim());
  }
  const flat = paragraphs.flatMap((p) => [...p, '']);

  const entries: { codes: string[]; title: string; credits?: string; body: string[] }[] = [];
  let current: (typeof entries)[number] | null = null;
  for (let i = 0; i < flat.length; i++) {
    const line = flat[i]!;
    if (!line) {
      current = null; // a blank line ends a description
      continue;
    }
    if (STARTS_LIKE_HEADER.test(line)) {
      // Long titles wrap: try this line, then this line plus the next (unless the next is a header itself).
      const next = flat[i + 1];
      const candidates = [line, next && !STARTS_LIKE_HEADER.test(next) ? `${line} ${next}` : ''];
      const hit = candidates
        .map((c, k) => ({ m: c ? HEADER.exec(c) : null, k }))
        // A title never contains another course code or a sentence break ("ECON 214 and ECON 217. Annually.").
        .find((x) => x.m && !/\b[A-Z]{3,4}\s?\d{3}/.test(x.m[2]!) && !/\.\s/.test(x.m[2]!));
      if (hit && hit.m) {
        const codes = headerCodes(hit.m[1]!);
        if (codes.length) {
          current = { codes, title: hit.m[2]!.replace(/\s+/g, ' ').trim(), credits: hit.m[4]?.replace(/\s+/g, ''), body: [] };
          entries.push(current);
          i += hit.k;
          continue;
        }
      }
    }
    if (current) current.body.push(line);
  }

  const courses = new Map<string, CatalogueCourse>();
  for (const e of entries) {
    // Short unpunctuated lines after a finished sentence are the next heading ("Modes of Analysis"),
    // which some pdftotext runs put straight after the description: on one line, or one word per
    // line when the separator line of zero-width spaces is missing.
    let k = e.body.length;
    while (k > 1 && e.body[k - 1]!.length <= 60 && !/[.!?)\]:;,]$/.test(e.body[k - 1]!)) k--;
    if (k < e.body.length && /[.!?)]$/.test(e.body[k - 1]!) && e.body.slice(k).join(' ').length <= 60) e.body.length = k;
    const description = e.body.join(' ').replace(/\s+/g, ' ').replace(/(\w)- (\w)/g, '$1-$2').trim();
    for (const code of e.codes) {
      const prior = courses.get(code);
      // The same code can show up in a curriculum table too; keep the entry with a real description.
      if (prior && prior.description.length >= description.length) continue;
      courses.set(code, {
        code,
        title: e.title,
        ...(e.credits ? { credits: e.credits } : {}),
        description,
        ...(prerequisiteOf(description, 'pre') ? { prerequisites: prerequisiteOf(description, 'pre') } : {}),
        ...(prerequisiteOf(description, 'co') ? { corequisites: prerequisiteOf(description, 'co') } : {}),
        faculty,
      });
    }
  }
  return [...courses.values()];
}
