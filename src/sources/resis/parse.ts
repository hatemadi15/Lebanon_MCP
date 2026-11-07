import { z } from 'zod';
import { buildSnapshot, inferLinkRules, PRIMARY_COMPONENT } from '../../domain/catalog.js';
import { parseDays } from '../../domain/time.js';
import type { CatalogSnapshot, LinkRule, Meeting, Seats, Section, Term } from '../../domain/types.js';

/**
 * Parsers for René Adaimi's Resis read-only API (resis.org). Resis scrapes
 * the universities' public Banner schedules; we read its parsed JSON instead
 * of running a second scraper. Shapes follow the sample responses shared on
 * 2026-11-06 and are validated leniently: unknown fields are ignored and
 * malformed sections are skipped (and counted), not fatal.
 */

export const RESIS_UNI_IDS = { AUB: 1, LAU: 2 } as const;
export type ResisInstitution = keyof typeof RESIS_UNI_IDS;

const SemesterSchema = z.object({
  semesterID: z.union([z.number(), z.string()]).transform(String),
  semesterName: z.string(),
  lastUpdate: z.string(),
});
export const SemesterListSchema = z.array(SemesterSchema);

const SessionSchema = z.object({
  days: z.string().default(''),
  location: z.string().nullish(),
  type: z.string().default(''),
  instructor: z.string().default(''),
  start: z.string().default('TBA'),
  end: z.string().default('TBA'),
});

const SectionSchema = z.object({
  title: z.string(),
  crn: z.string().regex(/^\d{4,6}$/),
  subject: z.string().regex(/^[A-Z]{2,5}$/),
  num: z.string().regex(/^\w{2,6}$/),
  section: z.string(),
  sessions: z.array(SessionSchema).default([]),
  levels: z.array(z.string()).default([]),
  attributes: z.array(z.string()).optional(),
  credits: z.string().default(''),
  restrictions: z.union([z.record(z.string(), z.array(z.string())), z.array(z.unknown())]).optional(),
  prerequisites: z.unknown().optional(),
  seats: z.union([z.object({ capacity: z.coerce.number(), reserved: z.coerce.number() }), z.array(z.unknown())]).optional(),
  campus: z.string().nullish(),
  connected: z.array(z.string()).optional(),
  /** Per-section refresh time (added to the API on 2026-11-07). */
  lastUpdate: z.string().optional(),
});
export type ResisSection = z.infer<typeof SectionSchema>;

/**
 * getSemester returns the CRN -> section map directly; the sample files shared
 * earlier wrapped it as { time, semester, subjects, attributes, courses }.
 * Both shapes are accepted.
 */
export const CourseFileSchema = z.union([
  z.object({ courses: z.record(z.string(), z.unknown()) }).passthrough(),
  z.record(z.string().regex(/^\d{4,6}$/), z.unknown()).transform((courses) => ({ courses })),
]);

export interface ResisSemester {
  code: string;
  name: string;
  /** ISO timestamp (UTC) of Resis's most recent update to this semester. */
  lastUpdate: string;
}

/**
 * Resis timestamps are ISO 8601 with an offset (e.g. "2026-11-07T04:45:25+00:00")
 * since 2026-11-07. Older responses used "2026-11-06 18:15:25" in UTC, which is
 * still accepted. Output is UTC without milliseconds.
 */
export function resisTimestampToIso(s: string): string {
  const t = s.trim();
  const legacy = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2})$/.exec(t);
  if (legacy) return `${legacy[1]}T${legacy[2]}Z`;
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:?\d{2})$/.test(t)) {
    const ms = Date.parse(t);
    if (Number.isFinite(ms)) return new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z');
  }
  throw new Error(`Unrecognised Resis timestamp: ${s}`);
}

export function parseResisSemesters(json: unknown): ResisSemester[] {
  return SemesterListSchema.parse(json).map((s) => ({ code: s.semesterID, name: s.semesterName, lastUpdate: resisTimestampToIso(s.lastUpdate) }));
}

/** "13:05" -> 785; anything else (e.g. "TBA") -> null. */
function hhmm(s: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(s.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  return h < 24 && min < 60 ? h * 60 + min : null;
}

/** "Ibrahim Issa (P), Sara Khaddaj" -> ["Ibrahim Issa", "Sara Khaddaj"]. Drops markers like "(P)", "(El)" and "TBA". */
export function parseInstructors(s: string): string[] {
  return s
    .split(',')
    .map((n) => n.replace(/\([^)]*\)/g, '').replace(/\s+/g, ' ').trim())
    .filter((n) => n && !/^tba$/i.test(n));
}

function restrictionsOf(r: ResisSection): string[] {
  const out: string[] = [];
  if (r.restrictions && !Array.isArray(r.restrictions)) {
    for (const [rule, values] of Object.entries(r.restrictions)) {
      const label = rule.replace(/\s+/g, ' ').trim().replace(/:$/, '');
      out.push(values.length ? `${label}: ${values.join('; ')}` : label);
    }
  }
  if (typeof r.prerequisites === 'string' && r.prerequisites.trim()) out.push(`Prerequisites: ${r.prerequisites.trim()}`);
  return out;
}

function seatsOf(r: ResisSection): Seats | null {
  if (!r.seats || Array.isArray(r.seats) || !Number.isFinite(r.seats.capacity)) return null;
  // `reserved` behaves like Banner's "Actual" (enrolled) count in the LAU sample: it hovers around and
  // sometimes exceeds capacity. TODO(resis): confirm the meaning with René.
  const enrolled = Number.isFinite(r.seats.reserved) ? r.seats.reserved : 0;
  return { capacity: r.seats.capacity, enrolled, remaining: r.seats.capacity - enrolled, waitlistCapacity: null, waitlistEnrolled: null };
}

export function resisSectionToDomain(r: ResisSection, termCode: string): Section {
  const meetings: Meeting[] = r.sessions.map((s) => {
    let start = hhmm(s.start);
    let end = hhmm(s.end);
    if (start === null || end === null || end <= start) start = end = null;
    const location = s.location?.trim();
    return {
      days: start === null ? [] : parseDays(s.days),
      start,
      end,
      location: location && !/^tba$/i.test(location) ? location : null,
      scheduleType: s.type || 'Unknown',
      startDate: null, // not provided by Resis
      endDate: null,
      instructors: parseInstructors(s.instructor),
    };
  });
  const types = [...new Set(meetings.map((m) => m.scheduleType))];
  const instructors: string[] = [];
  for (const m of meetings) for (const n of m.instructors) if (!instructors.includes(n)) instructors.push(n);
  const credits = r.credits.trim() === '' ? null : Number(r.credits);
  return {
    id: `${termCode}:${r.crn}`,
    termCode,
    crn: r.crn,
    subject: r.subject,
    courseNumber: r.num,
    courseKey: `${r.subject} ${r.num}`,
    section: r.section,
    title: r.title.trim(),
    // Same convention as Banner: a CRN with meetings of several types is "Multiple Sessions".
    scheduleType: types.length === 1 ? types[0]! : types.length > 1 ? 'Multiple Sessions' : 'Unknown',
    credits: credits !== null && Number.isFinite(credits) ? credits : null,
    attributes: r.attributes ?? [],
    levels: r.levels,
    campus: r.campus?.trim() || null,
    instructionalMethod: null,
    meetings,
    instructors,
    seats: seatsOf(r),
    restrictions: restrictionsOf(r),
    updatedAt: safeTimestamp(r.lastUpdate),
  };
}

function safeTimestamp(s: string | undefined): string | null {
  if (!s) return null;
  try {
    return resisTimestampToIso(s);
  } catch {
    return null;
  }
}

/**
 * Explicit lecture <-> companion pairs from Resis's `connected` field. Links
 * are read in both directions (a few are one-sided in the samples) and links to
 * CRNs that are not in the data are dropped. Courses with companion sections
 * but no links keep the inferred rule.
 */
export function resisLinkRules(raw: ResisSection[], sections: Section[]): LinkRule[] {
  const byCrn = new Map(sections.map((s) => [s.crn, s]));
  const byId = new Map(sections.map((s) => [s.id, s]));
  const inferred = new Map(inferLinkRules(sections).map((r) => [r.courseKey, r]));
  const links = new Map<string, Set<string>>(); // primary section id -> companion ids
  for (const r of raw) {
    const self = byCrn.get(r.crn);
    if (!self) continue;
    for (const other of r.connected ?? []) {
      const o = byCrn.get(other);
      if (!o || o.courseKey !== self.courseKey) continue;
      const selfPrimary = (self.credits ?? 0) > 0;
      const otherPrimary = (o.credits ?? 0) > 0;
      if (selfPrimary === otherPrimary) continue; // only primary <-> companion links are meaningful
      const [p, c] = selfPrimary ? [self, o] : [o, self];
      if (!links.has(p.id)) links.set(p.id, new Set());
      links.get(p.id)!.add(c.id);
    }
  }
  const rules = new Map(inferred);
  const byCourse = new Map<string, Record<string, string[]>>();
  for (const [primaryId, comps] of links) {
    const key = byId.get(primaryId)!.courseKey;
    const pairs = byCourse.get(key) ?? {};
    pairs[primaryId] = [...comps].sort();
    byCourse.set(key, pairs);
  }
  for (const [courseKey, pairs] of byCourse) {
    const companionTypes = new Set<string>();
    for (const ids of Object.values(pairs)) for (const id of ids) companionTypes.add(byId.get(id)!.scheduleType);
    const base = inferred.get(courseKey);
    const components = [PRIMARY_COMPONENT, ...[...new Set([...(base?.components.filter((c) => c !== PRIMARY_COMPONENT) ?? []), ...companionTypes])].sort()];
    rules.set(courseKey, { courseKey, components, pairs, basis: 'resis' });
  }
  return [...rules.values()].sort((a, b) => a.courseKey.localeCompare(b.courseKey));
}

export interface ResisParseResult {
  snapshot: CatalogSnapshot;
  skipped: number;
}

/** Convert one Resis semester response into our normalized snapshot. */
export function resisToSnapshot(args: {
  institution: ResisInstitution;
  term: Term;
  lastUpdate: string;
  data: unknown;
}): ResisParseResult {
  const file = CourseFileSchema.parse(args.data);
  const raw: ResisSection[] = [];
  let skipped = 0;
  for (const value of Object.values(file.courses)) {
    const r = SectionSchema.safeParse(value);
    if (r.success) raw.push(r.data);
    else skipped++;
  }
  const sections = raw.map((r) => resisSectionToDomain(r, args.term.code));
  const snapshot = buildSnapshot({
    institution: args.institution,
    source: `Resis (resis.org), parsed from the ${args.institution} Banner class schedule`,
    sourceUrl: 'https://resis.org',
    term: args.term,
    fetchedAt: args.lastUpdate,
    sections,
  });
  snapshot.linkRules = resisLinkRules(raw, snapshot.sections);
  return { snapshot, skipped };
}
