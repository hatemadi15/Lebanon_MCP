/**
 * Course references in catalogue prose. AUB writes lists in shorthand, so
 * "CHEN 314, 490, 590", "MATH 218/219" and "ENGL 203, and ENGL 206" each name
 * several courses; "all ENMG courses except ENMG 601, 604" names exclusions;
 * "EECE 4xx" and "EECE 300 or 400 level courses" name levels; and "CMPS elective numbered
 * 214 or above" names everything from a number up ("CMPS 214+").
 */
export interface CourseRefs {
  /** Course codes named in the text ("MECH 310"), shorthand expanded, in order of appearance. */
  courses: string[];
  /** Codes that follow "except", "excluding", "other than"... in the same sentence. */
  excluded: string[];
  /** Level patterns such as "EECE 4xx", or "CMPS 214+" for "numbered 214 or above". */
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

/** "EECE 300 or 400 level courses", "EECE 300- and 400-level": a subject, then levels. */
const LEVELS_AFTER = /\b([A-Z]{3,4})\s?((?:[1-9]00\s*-?\s*(?:,|\/|or|and|,\s*or|,\s*and)\s*)*[1-9]00)\s*-?\s*levels?\b/g;
/** "300 or 400 level EECE courses", "300-level EECE": levels, then a subject. */
const LEVELS_BEFORE = /\b((?:[1-9]00\s*-?\s*(?:,|\/|or|and|,\s*or|,\s*and)\s*)*[1-9]00)\s*-?\s*levels?\s+([A-Z]{3,4})\b/g;
/** "EECE with a number equal to, or greater than, 300", "CMPS courses numbered above 299". */
const FROM_ABOVE = /\b([A-Z]{3,4})\b[^.;:()\n\d]{0,40}?\b(?:equal\s+to,?\s+or\s+)?(?:greater\s+than|higher\s+than|above),?\s+(\d{3})\b/g;
/** Words before "... or above" that make it a placement or prerequisite, not a list of courses. */
const NOT_A_LIST_CONTEXT = /\b(?:placed|placement|prerequisites?|eligib\w*|admission|admitted|grades?|scores?|standing)\b/i;
/** "CMPS elective numbered 214 or above", "MATH 218 or higher". */
const OR_ABOVE = /\b([A-Z]{3,4})\b[^.;:()\n\d]{0,40}?\b(\d{3})\s+or\s+(?:above|higher|greater|more)\b/g;

export function extractCourseRefs(text: string, knownSubjects?: ReadonlySet<string>): CourseRefs {
  const courses: string[] = [];
  const excluded: string[] = [];
  const patterns: string[] = [];
  const push = (list: string[], v: string) => {
    if (!list.includes(v)) list.push(v);
  };
  const isSubject = (s: string) => !knownSubjects || knownSubjects.has(s);
  // Everything from a number up: "CMPS 214+" (strictly above N means N + 1 and up). Not where it
  // describes a placement or prerequisite ("placed them in ENGL 203 or above").
  for (const re of [FROM_ABOVE, OR_ABOVE]) {
    re.lastIndex = 0;
    for (let m = re.exec(text); m; m = re.exec(text)) {
      if (!isSubject(m[1]!)) continue;
      if (NOT_A_LIST_CONTEXT.test(text.slice(Math.max(0, m.index - 60), m.index))) continue;
      const strictly = re === FROM_ABOVE && !/equal\s+to/i.test(m[0]) && /greater\s+than|higher\s+than|above/i.test(m[0]);
      push(patterns, `${m[1]} ${Number(m[2]) + (strictly ? 1 : 0)}+`);
    }
  }
  // Whole levels written out in words become "EECE 3xx" before the list is read.
  const levels = (nums: string, subj: string) => (isSubject(subj) ? [...nums.matchAll(/([1-9])00/g)].map((d) => `${subj} ${d[1]}xx`).join(', ') : null);
  text = text
    .replace(LEVELS_AFTER, (all, subj: string, nums: string) => levels(nums, subj) ?? all)
    .replace(LEVELS_BEFORE, (all, nums: string, subj: string) => levels(nums, subj) ?? all);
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

/**
 * Does `code` ("EECE 412") match a level pattern ("EECE 4xx") or a from-number-up pattern
 * ("EECE 300+")? From-number-up stops below 700, where AUB numbers theses and research.
 */
export function matchesPattern(code: string, pattern: string): boolean {
  const [subj, num] = code.split(' ');
  const [psubj, pnum] = pattern.split(' ');
  if (subj !== psubj || !num || !pnum) return false;
  if (pnum.endsWith('+')) {
    const n = Number(num.slice(0, 3));
    return n >= Number(pnum.slice(0, -1)) && n < 700;
  }
  return num[0] === pnum[0];
}
