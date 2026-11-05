import type { Day, Meeting, Section } from '../domain/types.js';

export interface Conflict {
  a: string;
  b: string;
  day: Day;
  /** Overlapping window, minutes after midnight (Asia/Beirut). */
  start: number;
  end: number;
}

function datesOverlap(a: Meeting, b: Meeting): boolean {
  if (!a.startDate || !a.endDate || !b.startDate || !b.endDate) return true;
  return a.startDate <= b.endDate && b.startDate <= a.endDate;
}

/** Overlap of two meetings on a given day, or null. TBA meetings never conflict (they are reported separately). */
export function meetingOverlap(a: Meeting, b: Meeting): { day: Day; start: number; end: number } | null {
  if (a.start === null || a.end === null || b.start === null || b.end === null) return null;
  if (!(a.start < b.end && b.start < a.end)) return null;
  if (!datesOverlap(a, b)) return null;
  const day = a.days.find((d) => b.days.includes(d));
  if (!day) return null;
  return { day, start: Math.max(a.start, b.start), end: Math.min(a.end, b.end) };
}

/** All pairwise time conflicts between distinct sections. Pure. */
export function findConflicts(sections: Section[]): Conflict[] {
  const out: Conflict[] = [];
  for (let i = 0; i < sections.length; i++) {
    for (let j = i + 1; j < sections.length; j++) {
      const si = sections[i]!;
      const sj = sections[j]!;
      for (const ma of si.meetings) {
        for (const mb of sj.meetings) {
          for (const d of ma.days) {
            if (!mb.days.includes(d)) continue;
            const o = meetingOverlap({ ...ma, days: [d] }, { ...mb, days: [d] });
            if (o) out.push({ a: si.id, b: sj.id, ...o });
          }
        }
      }
    }
  }
  return out;
}

/** True if the sections can be taken together (no timed overlaps). */
export function isConflictFree(sections: Section[]): boolean {
  return findConflicts(sections).length === 0;
}

/** Meetings with no published time/day — they cannot be checked. */
export function unscheduledMeetings(sections: Section[]): { sectionId: string; scheduleType: string }[] {
  const out: { sectionId: string; scheduleType: string }[] = [];
  for (const s of sections)
    for (const m of s.meetings)
      if (m.start === null || m.days.length === 0) out.push({ sectionId: s.id, scheduleType: m.scheduleType });
  return out;
}
