import { componentOf, PRIMARY_COMPONENT } from '../domain/catalog.js';
import { formatMinutes } from '../domain/time.js';
import { DAYS, DAY_NAMES, type Day, type LinkRule, type Meeting, type Section } from '../domain/types.js';
import { meetingOverlap } from './conflicts.js';

/**
 * Pure schedule generator: backtracking over per-course "bundles" (a primary
 * section plus any required companion sections such as recitations), with
 * hard-constraint filtering up front, incremental conflict checks, and
 * pruning on days-on-campus. No I/O.
 */

export interface Constraints {
  avoidDays?: Day[];
  /** Minutes after midnight; no meeting may start before this. */
  earliestStart?: number | null;
  /** Minutes after midnight; no meeting may end after this. */
  latestEnd?: number | null;
  preferredInstructors?: string[];
  /** Hard filter: sections taught by these instructors are excluded. */
  avoidedInstructors?: string[];
  /** Hard limit on any single gap between classes on the same day. */
  maxGapMinutes?: number | null;
  maxDaysOnCampus?: number | null;
  /** Exclude sections known to be full. Sections with unknown seat counts are kept. */
  onlyOpenSeats?: boolean;
  /** Only sections whose campus matches one of these (case-insensitive substring), e.g. ["Byblos", "Online"]. */
  campuses?: string[];
}

export interface GenerateRequest {
  /** Candidate sections for the term (may include other courses; filtered by course key). */
  sections: Section[];
  linkRules: LinkRule[];
  requiredCourses: string[];
  /** "Pick `count` more courses from this list" (e.g. electives). */
  chooseFrom?: { courses: string[]; count: number };
  /** Sections the student already has / wants to keep. */
  fixedSections?: Section[];
  constraints?: Constraints;
  limit?: number;
  /** Safety cap on complete schedules evaluated. */
  maxLeaves?: number;
}

export interface Metrics {
  daysOnCampus: Day[];
  earliestStart: number | null;
  latestEnd: number | null;
  totalGapMinutes: number;
  longestGapMinutes: number;
  preferredInstructorSections: number;
  fullSections: number;
  unknownSeatSections: number;
  tbaMeetings: number;
  /** Sections with no meetings at all (no published time), online sections excepted. */
  unscheduledSections: number;
  /** Physical campuses involved (online sections excluded). */
  campuses: string[];
}

export interface ScheduleOption {
  rank: number;
  score: number;
  courses: { courseKey: string; sections: Section[] }[];
  metrics: Metrics;
  /** Other section choices with an identical weekly timetable. */
  alternativeCount: number;
  alternatives: string[][];
  summary: string;
}

export interface GenerateResult {
  options: ScheduleOption[];
  leavesEvaluated: number;
  truncated: boolean;
  diagnostics: string[];
  tradeoffs: string[];
  notes: string[];
}

interface Bundle {
  courseKey: string;
  sections: Section[];
  meetings: Meeting[];
  localScore: number;
  /** Other section choices for this course with identical times and scoring attributes. */
  equivalents: string[][];
}

const norm = (s: string) =>
  s
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();

const matchesAny = (names: string[], queries: string[]) =>
  queries.length > 0 && names.some((n) => queries.some((q) => q && norm(n).includes(norm(q))));

export const normalizeCourseKey = (s: string) => {
  const m = /^\s*([A-Za-z]{2,5})\s*-?\s*(\w{3,5})\s*$/.exec(s);
  return m ? `${m[1]!.toUpperCase()} ${m[2]!.toUpperCase()}` : s.trim().toUpperCase();
};

type Reason = 'avoided day' | 'starts too early' | 'ends too late' | 'avoided instructor' | 'full' | 'other campus';

function hardReject(s: Section, c: Constraints): Reason | null {
  const avoid = new Set(c.avoidDays ?? []);
  for (const m of s.meetings) {
    if (m.days.some((d) => avoid.has(d))) return 'avoided day';
    if (c.earliestStart != null && m.start !== null && m.start < c.earliestStart) return 'starts too early';
    if (c.latestEnd != null && m.end !== null && m.end > c.latestEnd) return 'ends too late';
  }
  if (matchesAny(s.instructors, c.avoidedInstructors ?? [])) return 'avoided instructor';
  if (c.onlyOpenSeats && s.seats && s.seats.remaining <= 0) return 'full';
  if (c.campuses?.length && !c.campuses.some((want) => s.campus && norm(s.campus).includes(norm(want)))) return 'other campus';
  return null;
}

function meetingsConflict(a: Meeting[], b: Meeting[]): boolean {
  for (const x of a) for (const y of b) if (meetingOverlap(x, y)) return true;
  return false;
}

function daysOf(meetings: Meeting[]): Set<Day> {
  const s = new Set<Day>();
  for (const m of meetings) if (m.start !== null) for (const d of m.days) s.add(d);
  return s;
}

function buildBundles(
  courseKey: string,
  sections: Section[],
  rule: LinkRule | undefined,
  c: Constraints,
  diag: string[],
): Bundle[] {
  const rejected = new Map<Reason, number>();
  const kept: Section[] = [];
  for (const s of sections) {
    const r = hardReject(s, c);
    if (r) rejected.set(r, (rejected.get(r) ?? 0) + 1);
    else kept.push(s);
  }

  const why = () => {
    const parts = [...rejected.entries()].map(([r, n]) => `${n} ${r}`).join(', ');
    return parts ? ` (excluded: ${parts})` : '';
  };
  if (sections.length === 0) {
    diag.push(`${courseKey}: no sections found in this term.`);
    return [];
  }
  const primaries = kept.filter((s) => componentOf(s, rule) === PRIMARY_COMPONENT);
  if (primaries.length === 0) {
    diag.push(`${courseKey}: no lecture/main section satisfies your constraints${why()}.`);
    return [];
  }
  const companionsOf = (comp: string) => kept.filter((s) => componentOf(s, rule) === comp);
  const byId = new Map(sections.map((s) => [s.id, s]));

  // One primary section plus one section of each companion component it requires.
  let partial: Section[][] = [];
  for (const p of primaries) {
    let options: Section[][] = [[p]];
    let required: string[];
    let allowed: (s: Section) => boolean;
    if (rule?.pairs) {
      // Explicit links (Banner/Resis "connected"): only linked companions, and only the components this
      // primary actually links to. A primary with no links needs no companion.
      const linked = new Set(rule.pairs[p.id] ?? []);
      required = [...new Set([...linked].map((id) => byId.get(id)).filter((x): x is Section => !!x).map((x) => componentOf(x, rule)))].filter(
        (comp) => comp !== PRIMARY_COMPONENT,
      );
      allowed = (s) => linked.has(s.id);
    } else {
      // Inferred rule: any companion of each component type, but never across campuses.
      required = (rule?.components ?? []).filter((comp) => comp !== PRIMARY_COMPONENT);
      allowed = (s) => !p.campus || !s.campus || s.campus === p.campus;
    }
    for (const comp of required) {
      const next: Section[][] = [];
      for (const o of options) for (const s of companionsOf(comp)) if (allowed(s)) next.push([...o, s]);
      options = next;
    }
    partial = partial.concat(options);
  }
  if (partial.length === 0) {
    const companions = (rule?.components ?? []).filter((x) => x !== PRIMARY_COMPONENT).map((x) => x.toLowerCase());
    diag.push(`${courseKey}: no lecture has a matching ${companions.join('/') || 'companion'} section that fits your constraints${why()}.`);
    return [];
  }

  const preferred = c.preferredInstructors ?? [];
  const bundles: Bundle[] = [];
  const seen = new Map<string, Bundle>();
  for (const secs of partial) {
    const meetings = secs.flatMap((s) => s.meetings);
    // A bundle must be internally conflict-free (e.g. recitation vs its lecture).
    let ok = true;
    for (let i = 0; i < secs.length && ok; i++)
      for (let j = i + 1; j < secs.length && ok; j++) if (meetingsConflict(secs[i]!.meetings, secs[j]!.meetings)) ok = false;
    if (!ok) continue;
    const pref = secs.filter((s) => matchesAny(s.instructors, preferred)).length;
    const full = secs.filter((s) => s.seats && s.seats.remaining <= 0).length;
    const unknown = secs.filter((s) => !s.seats).length;
    // Collapse choices that are interchangeable for scheduling (same times, same score inputs).
    const key = `${signatureOf(secs)}#${pref}#${full}#${unknown}`;
    const existing = seen.get(key);
    if (existing) {
      existing.equivalents.push(secs.map((s) => s.crn));
      continue;
    }
    const localScore = pref * 10 - daysOf(meetings).size;
    const b: Bundle = { courseKey, sections: secs, meetings, localScore, equivalents: [] };
    seen.set(key, b);
    bundles.push(b);
  }
  if (bundles.length === 0) diag.push(`${courseKey}: every lecture/recitation combination overlaps internally.`);
  // Deterministic order: best local score first, then by section ids.
  bundles.sort(
    (a, b) => b.localScore - a.localScore || a.sections.map((s) => s.id).join().localeCompare(b.sections.map((s) => s.id).join()),
  );
  return bundles;
}

/** Campuses a student would have to be physically present at (online/outside sections excluded). */
export const physicalCampuses = (sections: Section[]) =>
  [...new Set(sections.map((s) => s.campus).filter((c): c is string => !!c && !/online|outside/i.test(c)))].sort();

export function computeMetrics(sections: Section[], preferred: string[] = []): Metrics {
  const byDay = new Map<Day, [number, number][]>();
  let tba = 0;
  for (const s of sections)
    for (const m of s.meetings) {
      if (m.start === null || m.end === null || m.days.length === 0) {
        tba++;
        continue;
      }
      for (const d of m.days) byDay.set(d, [...(byDay.get(d) ?? []), [m.start, m.end]]);
    }
  let total = 0;
  let longest = 0;
  let earliest: number | null = null;
  let latest: number | null = null;
  for (const intervals of byDay.values()) {
    intervals.sort((a, b) => a[0] - b[0]);
    let end = intervals[0]![1];
    earliest = earliest === null ? intervals[0]![0] : Math.min(earliest, intervals[0]![0]);
    for (const [s, e] of intervals.slice(1)) {
      if (s > end) {
        total += s - end;
        longest = Math.max(longest, s - end);
      }
      end = Math.max(end, e);
    }
    latest = latest === null ? end : Math.max(latest, end);
  }
  return {
    daysOnCampus: DAYS.filter((d) => byDay.has(d)),
    earliestStart: earliest,
    latestEnd: latest,
    totalGapMinutes: total,
    longestGapMinutes: longest,
    preferredInstructorSections: sections.filter((s) => matchesAny(s.instructors, preferred)).length,
    fullSections: sections.filter((s) => s.seats && s.seats.remaining <= 0).length,
    unknownSeatSections: sections.filter((s) => !s.seats).length,
    tbaMeetings: tba,
    unscheduledSections: sections.filter((s) => s.meetings.length === 0 && !/online/i.test(`${s.campus ?? ''} ${s.instructionalMethod ?? ''}`)).length,
    campuses: physicalCampuses(sections),
  };
}

/**
 * Scoring weights (higher is better). Kept simple and explicit so the
 * explanation shown to students matches what the ranking actually does.
 */
export const WEIGHTS = {
  perDayOnCampus: -12,
  perGapHour: -3,
  perPreferredSection: 8,
  perFullSection: -25,
  perTbaMeeting: -2,
  /**
   * A section with no published meeting times could land on any day, so it costs as much as a day on
   * campus. Without this, an unscheduled section looks ideal (it adds no days and no gaps).
   */
  perUnscheduledSection: -12,
  /** Per extra campus: LAU's Beirut and Byblos campuses are far apart. */
  perExtraCampus: -40,
  /** Up to +4 for a later first class (one point per hour after 8:00). */
  laterStartPerHour: 1,
} as const;

export function scoreMetrics(m: Metrics): number {
  const later = m.earliestStart === null ? 0 : Math.min(4, Math.max(0, (m.earliestStart - 480) / 60));
  const s =
    100 +
    WEIGHTS.perDayOnCampus * m.daysOnCampus.length +
    (WEIGHTS.perGapHour * m.totalGapMinutes) / 60 +
    WEIGHTS.perPreferredSection * m.preferredInstructorSections +
    WEIGHTS.perFullSection * m.fullSections +
    WEIGHTS.perTbaMeeting * m.tbaMeetings +
    WEIGHTS.perUnscheduledSection * m.unscheduledSections +
    WEIGHTS.perExtraCampus * Math.max(0, m.campuses.length - 1) +
    WEIGHTS.laterStartPerHour * later;
  return Math.round(s * 10) / 10;
}

const fmtDuration = (min: number) => (min >= 60 ? `${Math.floor(min / 60)}h${min % 60 ? ` ${min % 60}m` : ''}` : `${min}m`);

export function describe(m: Metrics): string {
  const days = m.daysOnCampus.map((d) => DAY_NAMES[d].slice(0, 3)).join('/') || 'no timed meetings';
  const parts = [
    `${m.daysOnCampus.length} day${m.daysOnCampus.length === 1 ? '' : 's'} on campus (${days})`,
    `classes ${formatMinutes(m.earliestStart)}–${formatMinutes(m.latestEnd)}`,
    m.longestGapMinutes ? `longest gap ${fmtDuration(m.longestGapMinutes)}` : 'no gaps',
  ];
  if (m.preferredInstructorSections) parts.push(`${m.preferredInstructorSections} section(s) with preferred instructors`);
  if (m.fullSections) parts.push(`${m.fullSections} section(s) currently full`);
  if (m.tbaMeetings) parts.push(`${m.tbaMeetings} meeting(s) with time TBA`);
  if (m.unscheduledSections) parts.push(`${m.unscheduledSections} section(s) with no published times`);
  if (m.campuses.length > 1) parts.push(`campuses: ${m.campuses.join(' + ')}`);
  return parts.join('; ');
}

const signatureOf = (sections: Section[]) =>
  sections
    .flatMap((s) => s.meetings.flatMap((m) => m.days.map((d) => `${d}${m.start}-${m.end}`)))
    .sort()
    .join('|');

export function generateSchedules(req: GenerateRequest): GenerateResult {
  const c = req.constraints ?? {};
  const limit = Math.min(Math.max(req.limit ?? 5, 1), 20);
  const maxLeaves = req.maxLeaves ?? 200_000;
  const diagnostics: string[] = [];
  const notes: string[] = [];
  const preferred = c.preferredInstructors ?? [];

  const required = [...new Set(req.requiredCourses.map(normalizeCourseKey))];
  const choose = req.chooseFrom
    ? {
        courses: [...new Set(req.chooseFrom.courses.map(normalizeCourseKey))].filter((k) => !required.includes(k)),
        count: Math.max(0, req.chooseFrom.count),
      }
    : null;
  const fixed = req.fixedSections ?? [];
  const fixedCourseKeys = new Set(fixed.map((s) => s.courseKey));
  const fixedMeetings = fixed.flatMap((s) => s.meetings);
  for (let i = 0; i < fixed.length; i++)
    for (let j = i + 1; j < fixed.length; j++)
      if (meetingsConflict(fixed[i]!.meetings, fixed[j]!.meetings))
        diagnostics.push(`Your fixed sections ${fixed[i]!.courseKey} (CRN ${fixed[i]!.crn}) and ${fixed[j]!.courseKey} (CRN ${fixed[j]!.crn}) overlap.`);

  const bySection = new Map<string, Section[]>();
  for (const s of req.sections) bySection.set(s.courseKey, [...(bySection.get(s.courseKey) ?? []), s]);
  const ruleFor = (k: string) => req.linkRules.find((r) => r.courseKey === k);

  // Bundles per course, pre-filtered against fixed sections.
  const bundleCache = new Map<string, Bundle[]>();
  const bundlesFor = (k: string, report: boolean): Bundle[] => {
    if (!bundleCache.has(k)) {
      const local: string[] = [];
      const all = buildBundles(k, bySection.get(k) ?? [], ruleFor(k), c, local);
      const compatible = all.filter((b) => !meetingsConflict(b.meetings, fixedMeetings));
      if (all.length && !compatible.length) local.push(`${k}: every option overlaps your fixed sections.`);
      if (report) diagnostics.push(...local);
      bundleCache.set(k, compatible);
    }
    return bundleCache.get(k)!;
  };

  const requiredBundles = required
    .filter((k) => !fixedCourseKeys.has(k))
    .map((k) => ({ k, bundles: bundlesFor(k, true) }))
    .sort((a, b) => a.bundles.length - b.bundles.length); // most constrained first
  const chooseCandidates = choose ? choose.courses.filter((k) => bundlesFor(k, false).length > 0) : [];
  if (choose && chooseCandidates.length < choose.count)
    diagnostics.push(
      `Only ${chooseCandidates.length} of the ${choose.courses.length} optional courses have any section that fits your constraints; ${choose.count} were requested.`,
    );

  const feasibleStart = requiredBundles.every((r) => r.bundles.length > 0) && (!choose || chooseCandidates.length >= choose.count);

  const best = new Map<string, { score: number; picks: Bundle[]; metrics: Metrics; alts: string[][] }>();
  let leaves = 0;
  let truncated = false;
  const picks: Bundle[] = [];
  const chosenMeetings: Meeting[] = [...fixedMeetings];

  const fits = (b: Bundle) => {
    if (meetingsConflict(b.meetings, chosenMeetings)) return false;
    if (c.maxDaysOnCampus != null) {
      const d = daysOf([...chosenMeetings, ...b.meetings]);
      if (d.size > c.maxDaysOnCampus) return false;
    }
    return true;
  };

  const leaf = () => {
    leaves++;
    const sections = [...fixed, ...picks.flatMap((p) => p.sections)];
    const metrics = computeMetrics(sections, preferred);
    if (c.maxGapMinutes != null && metrics.longestGapMinutes > c.maxGapMinutes) return;
    const score = scoreMetrics(metrics);
    const sig = signatureOf(picks.flatMap((p) => p.sections));
    const prev = best.get(sig);
    const crns = picks.flatMap((p) => p.sections.map((s) => s.crn));
    if (!prev) best.set(sig, { score, picks: [...picks], metrics, alts: [] });
    else if (score > prev.score) best.set(sig, { score, picks: [...picks], metrics, alts: [...prev.alts, prev.picks.flatMap((p) => p.sections.map((s) => s.crn))] });
    else prev.alts.push(crns);
  };

  const recurse = (ri: number, chosenOptional: number, lastOptIdx: number) => {
    if (leaves >= maxLeaves) {
      truncated = true;
      return;
    }
    if (ri < requiredBundles.length) {
      for (const b of requiredBundles[ri]!.bundles) {
        if (!fits(b)) continue;
        picks.push(b);
        chosenMeetings.push(...b.meetings);
        recurse(ri + 1, chosenOptional, lastOptIdx);
        chosenMeetings.length -= b.meetings.length;
        picks.pop();
        if (truncated) return;
      }
      return;
    }
    if (choose && chosenOptional < choose.count) {
      for (let i = lastOptIdx + 1; i < chooseCandidates.length; i++) {
        // Not enough candidates left to fill the remaining slots.
        if (chooseCandidates.length - i < choose.count - chosenOptional) break;
        for (const b of bundlesFor(chooseCandidates[i]!, false)) {
          if (!fits(b)) continue;
          picks.push(b);
          chosenMeetings.push(...b.meetings);
          recurse(ri, chosenOptional + 1, i);
          chosenMeetings.length -= b.meetings.length;
          picks.pop();
          if (truncated) return;
        }
      }
      return;
    }
    leaf();
  };

  if (feasibleStart && (requiredBundles.length > 0 || (choose && choose.count > 0))) recurse(0, 0, -1);

  const ranked = [...best.values()]
    .sort(
      (a, b) =>
        b.score - a.score ||
        a.picks.flatMap((p) => p.sections.map((s) => s.id)).join().localeCompare(b.picks.flatMap((p) => p.sections.map((s) => s.id)).join()),
    )
    .slice(0, limit);

  const options: ScheduleOption[] = ranked.map((r, i) => {
    // Swapping any course's bundle for an equivalent gives the same timetable.
    const swaps: string[][] = [];
    const base = r.picks.map((p) => p.sections.map((s) => s.crn));
    r.picks.forEach((p, pi) => {
      for (const eq of p.equivalents) swaps.push(base.flatMap((crns, j) => (j === pi ? eq : crns)));
    });
    const combos = r.picks.reduce((n, p) => n * (p.equivalents.length + 1), 1) - 1;
    return {
      rank: i + 1,
      score: r.score,
      courses: [
        ...fixed.map((s) => ({ courseKey: s.courseKey, sections: [s] })),
        ...r.picks.map((p) => ({ courseKey: p.courseKey, sections: p.sections })),
      ],
      metrics: r.metrics,
      alternativeCount: combos + r.alts.length,
      alternatives: [...swaps, ...r.alts].slice(0, 3),
      summary: describe(r.metrics),
    };
  });

  if (feasibleStart && options.length === 0) {
    if (truncated) diagnostics.push('The search limit was reached before a valid schedule was found; try fewer courses or looser constraints.');
    else diagnostics.push(explainNoCombination(requiredBundles, c));
  }

  // Notes students need to act on.
  const usedRules = new Set(options.flatMap((o) => o.courses.map((x) => x.courseKey)));
  for (const k of usedRules) {
    const r = ruleFor(k);
    if (r && r.basis === 'inferred' && !r.pairs)
      notes.push(
        `${k} requires one ${r.components.filter((x) => x !== PRIMARY_COMPONENT).map((x) => x.toLowerCase()).join(' and one ')} in addition to the lecture. The university does not publish which ones go together, so confirm the pairing on the official system before registering.`,
      );
  }
  for (const o of options) {
    if (o.metrics.campuses.length > 1)
      notes.push(`Option ${o.rank} has classes on more than one campus (${o.metrics.campuses.join(', ')}); set a campus constraint if that is not possible for you.`);
  }
  if (options.some((o) => o.metrics.unknownSeatSections > 0))
    notes.push('Seat availability is unknown for some sections in this data snapshot; check before registering.');
  if (options.some((o) => o.metrics.tbaMeetings > 0 || o.metrics.unscheduledSections > 0)) {
    notes.push('Some sections or meetings have no published time (TBA), so they could not be checked for conflicts. Confirm their times in AUBsis or Banner.');
  }

  return { options, leavesEvaluated: leaves, truncated, diagnostics, tradeoffs: tradeoffs(options), notes };
}

function explainNoCombination(required: { k: string; bundles: Bundle[] }[], c: Constraints): string {
  for (let i = 0; i < required.length; i++)
    for (let j = i + 1; j < required.length; j++) {
      const A = required[i]!;
      const B = required[j]!;
      const any = A.bundles.some((a) => B.bundles.some((b) => !meetingsConflict(a.meetings, b.meetings)));
      if (!any) return `Every available section of ${A.k} overlaps every available section of ${B.k} under your constraints.`;
    }
  const limits = [
    c.maxDaysOnCampus != null ? `at most ${c.maxDaysOnCampus} days on campus` : null,
    c.maxGapMinutes != null ? `gaps of at most ${c.maxGapMinutes} minutes` : null,
  ].filter(Boolean);
  return `No combination of these courses fits together${limits.length ? ` with ${limits.join(' and ')}` : ''}. Try relaxing a constraint.`;
}

function tradeoffs(options: ScheduleOption[]): string[] {
  if (options.length < 2) return [];
  const out: string[] = [];
  const pick = (label: string, f: (o: ScheduleOption) => number, better: 'min' | 'max', fmt: (v: number) => string) => {
    const vals = options.map(f);
    const target = better === 'min' ? Math.min(...vals) : Math.max(...vals);
    if (vals.every((v) => v === target)) return;
    const winners = options.filter((_, i) => vals[i] === target).map((o) => o.rank);
    out.push(`${label}: option${winners.length > 1 ? 's' : ''} ${winners.join(', ')} (${fmt(target)}).`);
  };
  pick('Fewest days on campus', (o) => o.metrics.daysOnCampus.length, 'min', (v) => `${v} days`);
  pick('Least waiting between classes', (o) => o.metrics.totalGapMinutes, 'min', (v) => `${fmtDuration(v)} total`);
  pick('Latest first class', (o) => o.metrics.earliestStart ?? 0, 'max', (v) => formatMinutes(v));
  pick('Earliest finish', (o) => o.metrics.latestEnd ?? 24 * 60, 'min', (v) => formatMinutes(v));
  pick('Most preferred instructors', (o) => o.metrics.preferredInstructorSections, 'max', (v) => `${v} section(s)`);
  if (out.length === 0) out.push('These options are equally good on days, gaps, start and finish times; they differ only in which sections you take.');
  return out;
}
