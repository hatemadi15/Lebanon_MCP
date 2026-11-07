import { DAYS, type Day } from './types.js';

/** "8:00 am" -> 480. Returns null for anything unparseable (e.g. "TBA"). */
export function parseClock(s: string): number | null {
  const m = /^\s*(\d{1,2}):(\d{2})\s*([ap])\.?m\.?\s*$/i.exec(s);
  if (!m) return null;
  let h = Number(m[1]);
  const min = Number(m[2]);
  if (h < 1 || h > 12 || min > 59) return null;
  const pm = m[3]!.toLowerCase() === 'p';
  if (h === 12) h = 0;
  return (pm ? h + 12 : h) * 60 + min;
}

/** "8:00 am - 8:50 am" -> [480, 530]; "TBA" -> [null, null]. */
export function parseTimeRange(s: string): [number | null, number | null] {
  const parts = s.split(/\s+-\s+/);
  if (parts.length !== 2) return [null, null];
  const a = parseClock(parts[0]!);
  const b = parseClock(parts[1]!);
  if (a === null || b === null || b <= a) return [null, null];
  return [a, b];
}

/** "MWF" -> ["M","W","F"]. Ignores unknown characters such as "&nbsp;". */
export function parseDays(s: string): Day[] {
  const out: Day[] = [];
  for (const ch of s.toUpperCase()) {
    if ((DAYS as readonly string[]).includes(ch) && !out.includes(ch as Day)) out.push(ch as Day);
  }
  return out;
}

/** "HH:MM" (24h) or "8am"/"8:30 pm" -> minutes. Used for user-supplied constraints. */
export function parseUserTime(s: string): number | null {
  const t = s.trim().toLowerCase();
  let m = /^(\d{1,2}):(\d{2})$/.exec(t);
  if (m) {
    const h = Number(m[1]);
    const min = Number(m[2]);
    return h < 24 && min < 60 ? h * 60 + min : null;
  }
  m = /^(\d{1,2})(?::(\d{2}))?\s*([ap])\.?m\.?$/.exec(t);
  if (m) return parseClock(`${m[1]}:${m[2] ?? '00'} ${m[3]}m`);
  return null;
}

/** 480 -> "08:00" */
export function formatMinutes(min: number | null): string {
  if (min === null) return 'TBA';
  const h = Math.floor(min / 60);
  const m = min % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
};

/** "Aug 31, 2026" -> "2026-08-31" */
export function parseBannerDate(s: string): string | null {
  const m = /^([A-Za-z]{3})[a-z]*\s+(\d{1,2}),\s*(\d{4})$/.exec(s.trim());
  if (!m) return null;
  const mo = MONTHS[m[1]!.toLowerCase()];
  if (!mo) return null;
  return `${m[3]}-${String(mo).padStart(2, '0')}-${String(Number(m[2])).padStart(2, '0')}`;
}
