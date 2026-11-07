import * as cheerio from 'cheerio';
import type { Element } from 'domhandler';
import { parseBannerDate, parseDays, parseTimeRange } from '../../domain/time.js';
import type { Meeting, Seats, Section, Term } from '../../domain/types.js';

/**
 * Parsers for Ellucian Banner 8 self-service "Dynamic Schedule" pages
 * (bwckschd.*). These are pure functions over HTML strings so they can be
 * tested against saved fixtures without touching the network.
 *
 * Privacy: instructor e-mail links present in the HTML are deliberately
 * ignored; only display names are kept.
 */

const clean = (s: string | undefined | null) => (s ?? '').replace(/ /g, ' ').replace(/\s+/g, ' ').trim();

/** Term dropdown on bwckschd.p_disp_dyn_sched. */
export function parseTerms(html: string): Term[] {
  const $ = cheerio.load(html);
  const terms: Term[] = [];
  $('select[name="p_term"] option').each((_, el) => {
    const code = clean($(el).attr('value'));
    const label = clean($(el).text());
    if (!/^\d{6}$/.test(code)) return;
    const viewOnly = /\(view only\)/i.test(label);
    terms.push({ code, name: label.replace(/\s*\(view only\)\s*/i, '').trim(), viewOnly });
  });
  return terms;
}

/** Subject multi-select on the term's search form (bwckgens.p_proc_term_date). */
export function parseSubjects(html: string): { code: string; name: string }[] {
  const $ = cheerio.load(html);
  const out: { code: string; name: string }[] = [];
  $('select[name="sel_subj"] option').each((_, el) => {
    const code = clean($(el).attr('value'));
    if (/^[A-Z]{2,5}$/.test(code)) out.push({ code, name: clean($(el).text()) });
  });
  return out;
}

const TITLE_RE = /^(.*) - (\d{5}) - ([A-Z]{2,5}) (\w{3,5}) - (\S+)$/;

function labelledValue(text: string, label: string): string | null {
  const re = new RegExp(`${label}:\\s*([^\\n]+)`);
  const m = re.exec(text);
  return m ? clean(m[1]) : null;
}

function splitList(v: string | null): string[] {
  return v ? v.split(',').map((x) => clean(x)).filter(Boolean) : [];
}

function parseInstructors($: cheerio.CheerioAPI, td: Element): string[] {
  // Drop mailto links/images so no e-mail address is ever read.
  const copy = $(td).clone();
  copy.find('a').remove();
  const raw = clean(copy.text());
  if (!raw || /^tba$/i.test(raw)) return [];
  return raw
    .split(',')
    .map((n) => clean(n.replace(/\(\s*P\s*\)/g, '')))
    .filter((n) => n && !/^tba$/i.test(n));
}

/** Results page of bwckschd.p_get_crse_unsec: one block per section. */
export function parseSectionListing(html: string, termCode: string): Section[] {
  const $ = cheerio.load(html);
  const sections: Section[] = [];
  $('th.ddtitle').each((_, th) => {
    const title = clean($(th).text());
    const m = TITLE_RE.exec(title);
    if (!m) return;
    const [, courseTitle, crn, subject, number, sectionCode] = m as unknown as string[];
    const bodyTd = $(th).closest('tr').next('tr').children('td').first();
    // Text of the details cell, excluding the nested meeting table, with <br> as newlines.
    const details = bodyTd.clone();
    details.find('table').remove();
    details.find('br').replaceWith('\n');
    const text = details
      .text()
      .split('\n')
      .map((l) => clean(l))
      .filter(Boolean)
      .join('\n');

    const scheduleType = clean(/^(.+?) Schedule Type$/m.exec(text)?.[1]) || 'Unknown';
    const credits = /^([\d.]+) Credits$/m.exec(text)?.[1];
    const campus = clean(/^(.+?) Campus$/m.exec(text)?.[1]) || null;
    const method = clean(/^(.+?) Instructional Method$/m.exec(text)?.[1]) || null;

    const meetings: Meeting[] = [];
    bodyTd.find('table.datadisplaytable tr').each((__, tr) => {
      const tds = $(tr).children('td');
      if (tds.length < 7) return;
      const cell = (i: number) => clean($(tds[i]).text());
      const [start, end] = parseTimeRange(cell(1));
      const [d1, d2] = cell(4).split(/\s+-\s+/);
      const where = cell(3);
      meetings.push({
        days: parseDays(cell(2)),
        start,
        end,
        location: where && !/^tba$/i.test(where) ? where : null,
        scheduleType: cell(5) || scheduleType,
        startDate: d1 ? parseBannerDate(d1) : null,
        endDate: d2 ? parseBannerDate(d2) : null,
        instructors: parseInstructors($, tds[6] as Element),
      });
    });

    const instructors: string[] = [];
    for (const mt of meetings) for (const n of mt.instructors) if (!instructors.includes(n)) instructors.push(n);

    sections.push({
      id: `${termCode}:${crn}`,
      termCode,
      crn: crn!,
      subject: subject!,
      courseNumber: number!,
      courseKey: `${subject} ${number}`,
      section: sectionCode!,
      title: clean(courseTitle),
      scheduleType,
      credits: credits ? Number(credits) : null,
      attributes: splitList(labelledValue(text, 'Attributes')),
      levels: splitList(labelledValue(text, 'Levels')),
      campus,
      instructionalMethod: method,
      meetings,
      instructors,
      seats: null,
      restrictions: [],
      updatedAt: null,
    });
  });
  return sections;
}

/** Detail page bwckschd.p_disp_detail_sched: seats, waitlist and restrictions. */
export function parseSectionDetail(html: string): { seats: Seats | null; restrictions: string[] } {
  const $ = cheerio.load(html);
  let seats: Seats | null = null;
  let waitlist: [number, number] | null = null;
  $('table.datadisplaytable tr').each((_, tr) => {
    const label = clean($(tr).children('th').first().text());
    const nums = $(tr)
      .children('td')
      .map((__, td) => Number(clean($(td).text())))
      .get();
    if (nums.length !== 3 || nums.some((n) => !Number.isFinite(n))) return;
    if (/^seats$/i.test(label)) {
      seats = { capacity: nums[0]!, enrolled: nums[1]!, remaining: nums[2]!, waitlistCapacity: null, waitlistEnrolled: null };
    } else if (/^waitlist seats$/i.test(label)) {
      waitlist = [nums[0]!, nums[1]!];
    }
  });
  if (seats && waitlist) {
    (seats as Seats).waitlistCapacity = waitlist[0];
    (seats as Seats).waitlistEnrolled = waitlist[1];
  }

  const body = $('td.dddefault').first().clone();
  body.find('table').remove();
  body.find('br').replaceWith('\n');
  const lines = body
    .text()
    .split('\n')
    .map((l) => clean(l))
    .filter(Boolean);
  const restrictions: string[] = [];
  const start = lines.findIndex((l) => /^Restrictions:?$/i.test(l));
  if (start >= 0) {
    let current = '';
    for (const l of lines.slice(start + 1)) {
      if (/^(Prerequisites|Corequisites|Return to Previous)/i.test(l)) break;
      if (/^(Must|May not|Cannot)\b/i.test(l)) {
        if (current) restrictions.push(current);
        current = l;
      } else {
        current = current ? `${current} ${l}` : l;
      }
    }
    if (current) restrictions.push(current);
  }
  return { seats, restrictions };
}
