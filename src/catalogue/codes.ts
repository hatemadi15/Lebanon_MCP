/**
 * Course references in catalogue prose. AUB writes lists in shorthand, so
 * "CHEN 314, 490, 590", "MATH 218/219" and "ENGL 203, and ENGL 206" each name
 * several courses; "all ENMG courses except ENMG 601, 604" names exclusions; and
 * "EECE 4xx" names a level.
 */
export interface CourseRefs {
  /** Course codes named in the text ("MECH 310"), shorthand expanded, in order of appearance. */
  courses: string[];
  /** Codes that follow "except", "excluding", "other than"... in the same sentence. */
  excluded: string[];
  /** Level patterns such as "EECE 4xx". */
  patterns: string[];
}

/** What may sit between two numbers of one list: "314, 490", "218/219", "202 and 210", "244. 246". */
const LIST_GAP = /^\s*(?:,|\/|&|\.|and|or|,\s*and|,\s*or)\s*$/i;
const EXCEPT = /\b(?:except(?:\s+for)?|excluding|other\s+than|with\s+the\s+exception\s+of|not\s+including|but\s+not)\b/i;
// A subject (3-4 capitals) with a number, or a bare number that may continue a list.
// "BMEN: 600, 602" (subject, colon, numbers) is also used.
const TOKEN = /\b([A-Z]{3,4})\s?:?\s?(\d{3}[A-Z]?|\d[xX]{2})\b|\b(\d{3}[A-Z]?|\d[xX]{2})\b/g;

export function normalizeCourseCode(raw: string): string | null {
  const m = /^\s*([A-Za-z]{3,4})\s*-?\s*(\d{3}[A-Za-z]?)\s*$/.exec(raw);
  return m ? `${m[1]!.toUpperCase()} ${m[2]!.toUpperCase()}` : null;
}

export function extractCourseRefs(text: string, knownSubjects?: ReadonlySet<string>): CourseRefs {
  const courses: string[] = [];
  const excluded: string[] = [];
  const patterns: string[] = [];
  const push = (list: string[], v: string) => {
    if (!list.includes(v)) list.push(v);
  };
  // Sentence by sentence, so "except" only reaches the end of its own sentence.
  // A period followed by a digit ("244. 246") does not end a sentence.
  // Cross-listed "MATH/STAT 234" names MATH 234 and STAT 234.
  // Ranges "SOAN 240–242" name SOAN 240, 241 and 242 (short ranges only).
  const expanded = text
    .replace(/\b([A-Z]{3,4})\/([A-Z]{3,4})\s?(\d{3}[A-Z]?)\b/g, '$1 $3/$2 $3')
    .replace(/\b([A-Z]{3,4})\s?(\d{3})\s?[–-]\s?(\d{3})\b/g, (all, subj: string, a: string, b: string) => {
      const from = Number(a);
      const to = Number(b);
      if (to <= from || to - from > 15) return all;
      return Array.from({ length: to - from + 1 }, (_, k) => `${subj} ${from + k}`).join(', ');
    });
  for (const sentence of expanded.split(/(?<=[.;:!?])\s+(?=\D)|\n+/)) {
    let subject: string | null = null;
    let excluding = false;
    // An "except" inside brackets ends at its closing bracket: "(except CMPS 260 and CMPS 269), BIOL 251".
    let depth = 0;
    let excludeDepth = 0;
    let lastEnd = 0;
    const count = (s: string, ch: string) => s.split(ch).length - 1;
    TOKEN.lastIndex = 0;
    for (let m = TOKEN.exec(sentence); m; m = TOKEN.exec(sentence)) {
      const gap = sentence.slice(lastEnd, m.index);
      lastEnd = TOKEN.lastIndex;
      const ex = EXCEPT.exec(gap);
      const head = ex ? gap.slice(0, ex.index) : gap;
      depth += count(head, '(') - count(head, ')');
      if (excluding && depth < excludeDepth) excluding = false;
      if (ex) {
        excluding = true;
        excludeDepth = depth;
        const tail = gap.slice(ex.index);
        depth += count(tail, '(') - count(tail, ')');
        if (depth < excludeDepth) excluding = false;
      }
      if (m[1]) {
        if (knownSubjects && !knownSubjects.has(m[1])) {
          subject = null;
          continue;
        }
        subject = m[1];
        const num = m[2]!;
        if (/x/i.test(num)) push(patterns, `${subject} ${num[0]}xx`);
        else push(excluding ? excluded : courses, `${subject} ${num.toUpperCase()}`);
      } else if (m[3] && subject && LIST_GAP.test(gap)) {
        if (/x/i.test(m[3])) push(patterns, `${subject} ${m[3][0]}xx`);
        else push(excluding ? excluded : courses, `${subject} ${m[3].toUpperCase()}`);
      } else {
        subject = null; // a number that isn't part of a course list, e.g. "150 credits"
      }
    }
  }
  return { courses, excluded, patterns };
}

/** Does `code` ("EECE 412") match a level pattern ("EECE 4xx")? */
export function matchesPattern(code: string, pattern: string): boolean {
  const [subj, num] = code.split(' ');
  const [psubj, pnum] = pattern.split(' ');
  return subj === psubj && !!num && !!pnum && num[0] === pnum[0];
}
