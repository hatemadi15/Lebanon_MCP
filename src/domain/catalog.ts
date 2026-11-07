import type { CatalogSnapshot, Course, LinkRule, Section, Term } from './types.js';

/**
 * Derive course records from sections. Title/attributes come from the
 * credit-bearing sections when available (recitations often carry 0 credits).
 */
export function deriveCourses(sections: Section[]): Course[] {
  const byKey = new Map<string, Section[]>();
  for (const s of sections) {
    const list = byKey.get(s.courseKey) ?? [];
    list.push(s);
    byKey.set(s.courseKey, list);
  }
  const courses: Course[] = [];
  for (const [key, list] of byKey) {
    const primary = list.filter((s) => (s.credits ?? 0) > 0);
    const ref = (primary[0] ?? list[0])!;
    const credits = list.reduce<number | null>((m, s) => (s.credits === null ? m : Math.max(m ?? 0, s.credits)), null);
    const attributes = [...new Set(list.flatMap((s) => s.attributes))];
    courses.push({ key, subject: ref.subject, number: ref.courseNumber, title: ref.title, credits, attributes });
  }
  return courses.sort((a, b) => a.key.localeCompare(b.key));
}

/**
 * Infer which components a student must take together.
 *
 * AUB's public schedule does not publish Banner link identifiers. What it does
 * show (verified on Fall 2026-27 data): courses such as MATH 201 and ECON 212
 * list credit-bearing "Lecture" sections plus separate 0-credit "Recitation"
 * sections, while courses such as EECE 230 embed the lab as a second meeting
 * inside the same CRN. So: every 0-credit schedule type is a required
 * companion component; all credit-bearing sections form the primary
 * component. Without explicit pairs, any lecture may combine with any
 * recitation, and tool responses ask students to verify this.
 */
export function inferLinkRules(sections: Section[]): LinkRule[] {
  const byKey = new Map<string, Section[]>();
  for (const s of sections) {
    const list = byKey.get(s.courseKey) ?? [];
    list.push(s);
    byKey.set(s.courseKey, list);
  }
  const rules: LinkRule[] = [];
  for (const [courseKey, list] of byKey) {
    const zeroCreditTypes = new Set<string>();
    const creditTypes = new Set<string>();
    for (const s of list) ((s.credits ?? 0) > 0 ? creditTypes : zeroCreditTypes).add(s.scheduleType);
    const companions = [...zeroCreditTypes].filter((t) => !creditTypes.has(t)).sort();
    if (companions.length === 0 || creditTypes.size === 0) continue;
    rules.push({ courseKey, components: [PRIMARY_COMPONENT, ...companions], basis: 'inferred' });
  }
  return rules.sort((a, b) => a.courseKey.localeCompare(b.courseKey));
}

/** Pseudo component name for "any credit-bearing section of the course". */
export const PRIMARY_COMPONENT = 'Primary';

/** Component a section belongs to under a rule. */
export function componentOf(section: Section, rule: LinkRule | undefined): string {
  if (!rule) return PRIMARY_COMPONENT;
  if ((section.credits ?? 0) > 0) return PRIMARY_COMPONENT;
  return rule.components.includes(section.scheduleType) ? section.scheduleType : PRIMARY_COMPONENT;
}

/** Canonical section order: course key, then section code in natural order (E2 before E10). */
export const compareSections = (a: Section, b: Section) =>
  a.courseKey.localeCompare(b.courseKey) || a.section.localeCompare(b.section, 'en', { numeric: true });

export function buildSnapshot(args: {
  institution: CatalogSnapshot['institution'];
  source: string;
  sourceUrl: string;
  term: Term;
  fetchedAt: string;
  sections: Section[];
}): CatalogSnapshot {
  const sections = [...args.sections].sort(compareSections);
  return {
    institution: args.institution,
    source: args.source,
    sourceUrl: args.sourceUrl,
    term: args.term,
    fetchedAt: args.fetchedAt,
    courses: deriveCourses(sections),
    sections,
    linkRules: inferLinkRules(sections),
  };
}
