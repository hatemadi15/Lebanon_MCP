import { componentOf, PRIMARY_COMPONENT } from '../domain/catalog.js';
import type { LinkRule, Section } from '../domain/types.js';

export interface ComponentCheck {
  /** Required companion sections (or a lecture) that are not in the selection. */
  missing: string[];
  /** Selected companions that do not belong with the selected lecture. */
  mismatched: string[];
}

const label = (s: Section) => `${s.courseKey} ${s.section} (CRN ${s.crn})`;
const compName = (c: string) => (c === PRIMARY_COMPONENT ? 'lecture' : c.toLowerCase());

/** Check that a hand-picked set of sections includes each course's required companions, correctly paired. Pure. */
export function checkComponents(selected: Section[], rules: LinkRule[], catalogSections: Section[] = selected): ComponentCheck {
  const missing: string[] = [];
  const mismatched: string[] = [];
  const byId = new Map(catalogSections.map((s) => [s.id, s]));
  for (const rule of rules) {
    const mine = selected.filter((s) => s.courseKey === rule.courseKey);
    if (mine.length === 0) continue;
    const primaries = mine.filter((s) => componentOf(s, rule) === PRIMARY_COMPONENT);
    const companions = mine.filter((s) => componentOf(s, rule) !== PRIMARY_COMPONENT);
    if (primaries.length === 0) {
      missing.push(`${rule.courseKey} needs a lecture section too.`);
      continue;
    }
    for (const p of primaries) {
      if (rule.pairs) {
        const linked = (rule.pairs[p.id] ?? []).map((id) => byId.get(id)).filter((x): x is Section => !!x);
        const comps = [...new Set(linked.map((x) => componentOf(x, rule)))];
        for (const comp of comps) {
          const options = linked.filter((x) => componentOf(x, rule) === comp);
          const chosen = companions.filter((x) => componentOf(x, rule) === comp);
          const opts = options.map((x) => `${x.section} (CRN ${x.crn})`).join(', ');
          if (chosen.length === 0) missing.push(`${label(p)} needs one of its ${compName(comp)} sections: ${opts}.`);
          for (const x of chosen)
            if (!options.some((o) => o.id === x.id)) mismatched.push(`${label(x)} does not go with ${label(p)}; pick one of: ${opts}.`);
        }
      } else {
        for (const comp of rule.components.filter((x) => x !== PRIMARY_COMPONENT)) {
          const chosen = companions.filter((x) => componentOf(x, rule) === comp);
          if (chosen.length === 0) missing.push(`${rule.courseKey} needs a ${compName(comp)} section too.`);
          for (const x of chosen)
            if (p.campus && x.campus && p.campus !== x.campus) mismatched.push(`${label(x)} is on the ${x.campus} campus but ${label(p)} is on ${p.campus}.`);
        }
      }
    }
  }
  return { missing, mismatched };
}

/** For display: which sections each section goes with, when the pairing is known. */
export function pairingMap(rule: LinkRule | undefined): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const [primary, comps] of Object.entries(rule?.pairs ?? {})) {
    out.set(primary, [...(out.get(primary) ?? []), ...comps]);
    for (const c of comps) out.set(c, [...(out.get(c) ?? []), primary]);
  }
  return out;
}
