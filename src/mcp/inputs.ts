import { z } from 'zod';
import { parseUserTime } from '../domain/time.js';
import type { Day } from '../domain/types.js';

const DAY_ALIASES: Record<string, Day> = {
  m: 'M', mon: 'M', monday: 'M',
  t: 'T', tu: 'T', tue: 'T', tues: 'T', tuesday: 'T',
  w: 'W', wed: 'W', wednesday: 'W',
  r: 'R', th: 'R', thu: 'R', thur: 'R', thurs: 'R', thursday: 'R',
  f: 'F', fri: 'F', friday: 'F',
  s: 'S', sat: 'S', saturday: 'S',
  u: 'U', sun: 'U', sunday: 'U',
};

export const DayInput = z
  .string()
  .max(12)
  .transform((s, ctx) => {
    const d = DAY_ALIASES[s.trim().toLowerCase()];
    if (!d) {
      ctx.addIssue({ code: 'custom', message: `Unknown day "${s}". Use Monday..Sunday or Banner codes M T W R F S U.` });
      return z.NEVER;
    }
    return d;
  });

export const TimeInput = z
  .string()
  .max(10)
  .transform((s, ctx) => {
    const m = parseUserTime(s);
    if (m === null) {
      ctx.addIssue({ code: 'custom', message: `Unknown time "${s}". Use 24h "HH:MM" or e.g. "9am".` });
      return z.NEVER;
    }
    return m;
  });

/** Accepts numbers too: AI clients often send codes like 202710 unquoted. */
const numeric = (schema: z.ZodString) => z.preprocess((v) => (typeof v === 'number' && Number.isInteger(v) ? String(v) : v), schema);

export const TermInput = numeric(z.string().min(4).max(40))
  .describe('Term code from list_terms (e.g. "202710") or its name (e.g. "Fall 2026-2027").');

export const InstitutionInput = z.enum(['AUB', 'LAU']).default('AUB').describe('University. Only AUB data is available today.');

export const CourseInput = z
  .string()
  .regex(/^\s*[A-Za-z]{2,5}\s*-?\s*\w{3,5}\s*$/, 'Use a course code like "EECE 230".')
  .describe('Course code, e.g. "EECE 230".');

export const CrnInput = numeric(z.string().regex(/^\d{4,6}$/, 'CRNs are 4-6 digit numbers.'));

export const NameInput = z.string().trim().min(1).max(80);
