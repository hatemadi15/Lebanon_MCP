/**
 * Catalogue page HTML (SharePoint rich-text fields) -> headed sections of plain text with the
 * courses each one names. Generic on purpose: department pages differ in layout, so the text is
 * kept close to the original and course codes are extracted alongside it.
 */
import * as cheerio from 'cheerio';
import type { AnyNode } from 'domhandler';
import { type CourseRefs, extractCourseRefs } from './codes.js';
import type { CatalogueSection, SectionKind } from './types.js';

export interface Block {
  kind: 'heading' | 'text';
  /** 1-5 for <h1>-<h5>; 6 for a paragraph that is only bold text (used as a sub-heading). */
  level?: number;
  text: string;
}

const clean = (s: string) =>
  s
    .replace(/[\u200b\u200c\u200d\ufeff]/g, '')
    .replace(/[\u00a0\t ]+/g, ' ')
    .replace(/\s*\n\s*/g, ' ')
    .trim();

export function htmlToBlocks(html: string): Block[] {
  const $ = cheerio.load(html);
  const blocks: Block[] = [];
  let prefix = '';
  let line = '';
  const flush = () => {
    const t = clean(line);
    if (t) blocks.push({ kind: 'text', text: prefix + t });
    line = '';
    prefix = '';
  };
  const walk = (nodes: AnyNode[], depth: number) => {
    for (const n of nodes) {
      if (n.type === 'text') {
        line += (n as unknown as { data: string }).data;
        continue;
      }
      if (n.type !== 'tag') continue;
      const el = n as unknown as { name: string; children: AnyNode[] };
      const tag = el.name.toLowerCase();
      if (['script', 'style', 'img', 'iframe', 'noscript'].includes(tag)) continue;
      if (/^h[1-6]$/.test(tag)) {
        flush();
        const t = clean($(n).text());
        if (t) blocks.push({ kind: 'heading', level: Math.min(5, Number(tag[1])), text: t });
        continue;
      }
      if (tag === 'br' || tag === 'hr') {
        const keep = prefix;
        flush();
        prefix = keep ? '  '.repeat(Math.max(0, depth - 1)) + '  ' : '';
        continue;
      }
      if (tag === 'ul' || tag === 'ol') {
        flush();
        walk(el.children, depth + 1);
        flush();
        continue;
      }
      if (tag === 'li') {
        flush();
        prefix = '  '.repeat(Math.max(0, depth - 1)) + '- ';
        walk(el.children, depth);
        flush();
        continue;
      }
      if (tag === 'table') {
        flush();
        $(n)
          .find('tr')
          .each((_, tr) => {
            const cells = $(tr)
              .children('td,th')
              .toArray()
              .map((c) => clean($(c).text()))
              .filter(Boolean);
            if (cells.length) blocks.push({ kind: 'text', text: cells.join(' | ') });
          });
        continue;
      }
      if (['p', 'div', 'section', 'article', 'blockquote', 'center'].includes(tag)) {
        flush();
        const all = clean($(n).text());
        const bold = clean($(n).find('strong,b').text());
        if (all && all === bold && all.length <= 100 && !$(n).find('li,table,p,div').length) {
          blocks.push({ kind: 'heading', level: 6, text: all.replace(/:$/, '') });
          continue;
        }
        walk(el.children, depth);
        flush();
        continue;
      }
      walk(el.children, depth); // inline: strong, em, span, a, u, font...
    }
  };
  walk($.root().children().toArray(), 0);
  flush();
  return blocks;
}

/** All blocks as one text, headings as "Heading:" lines (for list pages outside the catalogue). */
export function blocksToText(blocks: Block[]): string {
  return blocks
    .map((b) => (b.kind === 'heading' ? `${b.text.replace(/:$/, '')}:` : b.text))
    .join('\n')
    .trim();
}

/** Headings that name a degree, minor, track or concentration (not generic ones like "Minor Requirements"). */
const PROGRAM_NAME =
  /^(?:bachelor|diploma|certificate|ba|bs|be|bsc|barch|bba|bsn|b\.\s?[a-z])\b|\bmajor\s*:|\b(?:major|minor|concentration|track|emphasis|specialization|option)s? in\b|^track\s+[ivx\d]+\b|^(?:\w+\s+){0,6}(?:track|concentration|emphasis|stream)\s*:/i;
const GENERIC_HEADING = /\b(?:requirements?|structure|courses|electives?|overview|description)\s*:?$/i;
const namesProgram = (h: string) => PROGRAM_NAME.test(h) && !GENERIC_HEADING.test(h);
const SKIP =
  /curriculum|study plan|sample (?:program|plan|schedule)|suggested (?:plan|sequence|program)|recommended (?:sequence|plan)|\bterm [ivx]+\b|\byear (?:[ivx]+|one|two|three|four|[1-5])\b|(?:first|second|third|fourth|fifth|sophomore|junior|senior) year|mission|objectives?|outcomes?|vision|accreditation|faculty members?|chairperson|staff|contact|introduction|overview|facilities|laborator|research|history of the department|course descriptions?|^courses$|graduate (?:program|studies)|master|ph\.?\s?d|doctor|probation|dismissal|grading|attendance|withdrawal|readmission|dean's honor|honors? list|transfer|admission|advising|scholarship|award|prize|fees?\b|licens|promotion|frequency of courses|course numbers|numbering|study abroad|exchange program|guidelines|assurance of learning|career readiness|second degree|dual degree/i;

export function classifySection(heading: string, context?: string): SectionKind | null {
  const h = heading.toLowerCase();
  const ctx = (context ?? '').toLowerCase();
  if (SKIP.test(h)) return null;
  // The heading's own words decide first...
  if (/general education|understanding (?:communication|ourselves|the world|our role)|liberal arts|\blac\b/.test(h)) return 'general-education';
  if (/elective/.test(h)) return 'electives';
  if (/\bminors?\b/.test(h)) return 'minor';
  if (/concentration|track|emphasis|focus|specializ|stream|\barea\s+\d/.test(h)) return 'track';
  if (/\bmajor\b|degree|bachelor|\b(?:bs|ba|be|bsc|bba|bsn|barch)\b/.test(h)) return 'requirements';
  // ...generic headings ("Program Requirements", "Program Structure") take the kind of the program they belong to.
  if (/\bminors?\b/.test(ctx)) return 'minor';
  if (/concentration|track|emphasis/.test(ctx)) return 'track';
  if (/requirement|program|structure|\bcore\b|courses|credits/.test(h) || ctx) return 'requirements';
  return null;
}

/** Headings about the degree itself; when they follow a minor, they belong to the page's main degree again. */
const DEGREE_LEVEL = /\bmajor\b|degree|general education|focus area|technical elective|core courses/i;
const IS_DEGREE = /^(?:bachelor|ba|bs|be|bsc|barch|bba|bsn)\b|\bmajor\s*:/i;

/** Split blocks into sections at the page's main heading level; bold sub-headings stay inside as their own lines. */
export function blocksToSections(
  pageId: string,
  blocks: Block[],
  knownSubjects?: ReadonlySet<string>,
  /** For pages about one program (LAU): its name, used as the context of every section. */
  opts: { program?: string } = {},
): { sections: CatalogueSection[]; programs: string[] } {
  const realLevels = blocks.filter((b) => b.kind === 'heading' && b.level! <= 5).map((b) => b.level!);
  const boundary = realLevels.length ? Math.max(...realLevels) : 6;
  const programs: string[] = opts.program ? [opts.program] : [];
  const raw: { heading: string; context?: string; lines: string[] }[] = [];
  let context: string | undefined = opts.program;
  let current: (typeof raw)[number] | null = null;
  for (const b of blocks) {
    if (b.kind === 'heading' && b.level! <= boundary) {
      if (namesProgram(b.text)) {
        context = b.text;
        if (!programs.includes(b.text) && !/^(?:undergraduate )?programs?$/i.test(b.text)) programs.push(b.text);
      } else if (context && /\bminor\b|concentration|track/i.test(context) && DEGREE_LEVEL.test(b.text)) {
        context = programs.find((p) => IS_DEGREE.test(p));
      }
      current = { heading: b.text, context: context && context !== b.text ? context : undefined, lines: [] };
      raw.push(current);
      continue;
    }
    if (!current) continue; // text before the first heading: contacts, intro
    if (b.kind === 'heading') {
      current.lines.push(`${b.text}:`);
      if (namesProgram(b.text) && /track|concentration|emphasis|minor/i.test(b.text) && !programs.includes(b.text)) programs.push(b.text);
    } else current.lines.push(b.text);
  }
  const base: CatalogueSection[] = [];
  for (const r of raw) {
    const kind = classifySection(r.heading, r.context);
    const text = r.lines.join('\n').trim();
    if (!kind || !text) continue;
    const refs = extractCourseRefs(text, knownSubjects);
    if (!refs.courses.length && !refs.patterns.length) {
      // Faculty member tables ("Convener | ...") and lists of links to course pages carry no requirements.
      if (/\b(?:convener|chairperson|professors?|lecturers?|instructors?)\s*\|/i.test(text)) continue;
      const lines = text.split('\n').filter((l) => l.trim());
      if (lines.every((l) => /^\s*-\s.{1,70}\bcourses\s*$/i.test(l))) continue;
    }
    base.push({ id: '', heading: r.heading, context: r.context, kind, text, ...refs });
  }
  // Elective lists printed inside requirements, each right after its requirements section; a line
  // that points to "the list of X" gets the courses of that list on this page.
  const sections = base.flatMap((s) => [s, ...electiveLines(s, knownSubjects, (name) => namedListRefs(base, name))]);
  sections.forEach((s, i) => (s.id = `${pageId}#${i + 1}`));
  return { sections, programs };
}

const words = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

/** The courses of the page's lists named like `name` ("CCE Focus Area courses" -> "List of CCE Focus Area Courses"). */
function namedListRefs(sections: CatalogueSection[], name: string): CourseRefs | null {
  const n = words(name);
  if (n.split(' ').length < 2) return null; // "list of courses" names nothing in particular
  const hits = sections.filter((s) => words(s.heading).includes(n));
  if (!hits.length) return null;
  const uniq = (xs: string[]) => [...new Set(xs)];
  return {
    courses: uniq(hits.flatMap((s) => s.courses)),
    excluded: uniq(hits.flatMap((s) => s.excluded)),
    patterns: uniq(hits.flatMap((s) => s.patterns)),
  };
}

const ELECTIVE_LINE = /^\s*(?:-\s*)?([^:|]{3,70}?\belectives?\b[^:|]{0,40}):\s*(.+)$/i;
/** "...from the list of CCE Focus Area courses with a minimum of...": the list's name. */
const LIST_REF = /\b(?:from|in|on)\s+the\s+lists?\s+of\s+(.+?)(?=\s+(?:with|and|for|as|that|which|where|is|are|to)\b|[.;,(]|$)/i;

/**
 * Elective lists printed inside a program's requirements ("- Technical Electives: CMPS 2xx...",
 * "Chemical Engineering Electives: CHEN 413, CHEN 490..."), as electives sections of their own so
 * that "what counts as an elective for X" finds them. The requirements section keeps the line too.
 */
export function electiveLines(
  section: CatalogueSection,
  knownSubjects?: ReadonlySet<string>,
  /** Courses of a list the line refers to by name ("from the list of CCE Focus Area courses"). */
  namedList?: (name: string) => CourseRefs | null,
): CatalogueSection[] {
  if (section.kind !== 'requirements') return [];
  const out: CatalogueSection[] = [];
  for (const line of section.text.split('\n')) {
    const m = ELECTIVE_LINE.exec(line);
    if (!m) continue;
    let refs = extractCourseRefs(m[2]!, knownSubjects);
    const name = namedList ? LIST_REF.exec(m[2]!)?.[1] : undefined;
    const listed = name ? namedList!(name) : null;
    if (listed) {
      const uniq = (xs: string[]) => [...new Set(xs)];
      refs = {
        courses: uniq([...refs.courses, ...listed.courses]),
        excluded: uniq([...refs.excluded, ...listed.excluded]),
        patterns: uniq([...refs.patterns, ...listed.patterns]),
      };
    }
    // A level pattern ("EECE 300+") is a list on its own; one named course is not.
    if (!refs.patterns.length && refs.courses.length < 2) continue;
    out.push({ id: '', heading: m[1]!.trim(), context: section.context, kind: 'electives', text: line.trim().replace(/^-\s*/, ''), ...refs });
  }
  return out;
}
