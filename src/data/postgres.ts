import { compareSections } from '../domain/catalog.js';
import type { CatalogSnapshot, Course, Day, LinkRule, Meeting, Section, Term } from '../domain/types.js';
import type { Db } from './db.js';
import { MemoryCatalog } from './memory.js';
import type { CatalogRepository, CourseOffering, Institution, TermInfo } from './repository.js';
import type { SectionFilters } from './search.js';

const toTime = (min: number | null) => (min === null ? null : `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`);

/**
 * Replace one term's catalog with a fresh snapshot, atomically. Used by the
 * ingestion job (run as the planner_ingest role).
 */
export async function replaceTermSnapshot(db: Db, snap: CatalogSnapshot, allTerms: Term[] = []): Promise<void> {
  const inst = snap.institution;
  const code = snap.term.code;
  await db.transaction(async (tx) => {
    for (const t of [...allTerms.filter((x) => x.code !== code), snap.term]) {
      await tx.query(
        `insert into planner.terms (institution, code, name, view_only) values ($1,$2,$3,$4)
         on conflict (institution, code) do update set name = excluded.name,
           view_only = coalesce(excluded.view_only, planner.terms.view_only)`,
        [inst, t.code, t.name, t.viewOnly],
      );
    }
    await tx.query(`delete from planner.courses where institution = $1 and term_code = $2`, [inst, code]);

    await tx.query(
      `insert into planner.courses (institution, term_code, course_key, subject, number, title, credits, attributes)
       select $1, $2, x.key, x.subject, x.number, x.title, x.credits, x.attributes
       from jsonb_to_recordset($3::jsonb) as x(key text, subject text, number text, title text, credits numeric, attributes text[])`,
      [inst, code, JSON.stringify(snap.courses)],
    );

    const names = [...new Set(snap.sections.flatMap((s) => [...s.instructors, ...s.meetings.flatMap((m) => m.instructors)]))];
    await tx.query(`insert into planner.instructors (name) select unnest($1::text[]) on conflict (name) do nothing`, [names]);
    const idRows = await tx.query<{ id: string; name: string }>(`select id::text, name from planner.instructors where name = any($1::text[])`, [names]);
    const ids = new Map(idRows.map((r) => [r.name, Number(r.id)]));

    await tx.query(
      `insert into planner.sections (institution, term_code, crn, course_key, section, title, schedule_type, credits, attributes, levels,
         campus, instructional_method, restrictions, seats_capacity, seats_enrolled, seats_remaining, waitlist_capacity, waitlist_enrolled, updated_at)
       select $1, $2, x.crn, x."courseKey", x.section, x.title, x."scheduleType", x.credits, x.attributes, x.levels,
         x.campus, x."instructionalMethod", x.restrictions, (x.seats->>'capacity')::int, (x.seats->>'enrolled')::int,
         (x.seats->>'remaining')::int, (x.seats->>'waitlistCapacity')::int, (x.seats->>'waitlistEnrolled')::int, x."updatedAt"
       from jsonb_to_recordset($3::jsonb) as x(crn text, "courseKey" text, section text, title text, "scheduleType" text, credits numeric,
         attributes text[], levels text[], campus text, "instructionalMethod" text, restrictions text[], seats jsonb, "updatedAt" timestamptz)`,
      [inst, code, JSON.stringify(snap.sections)],
    );

    const sectionInstructors = snap.sections.flatMap((s) => s.instructors.map((n, position) => ({ crn: s.crn, id: ids.get(n), position })));
    await tx.query(
      `insert into planner.section_instructors (institution, term_code, crn, instructor_id, position)
       select $1, $2, x.crn, x.id, x.position from jsonb_to_recordset($3::jsonb) as x(crn text, id bigint, position smallint)`,
      [inst, code, JSON.stringify(sectionInstructors)],
    );

    const meetingRows = snap.sections.flatMap((s) =>
      s.meetings.flatMap((m, idx) =>
        (m.days.length ? m.days : [null]).map((day) => ({
          crn: s.crn,
          idx,
          day,
          start: toTime(m.start),
          end: toTime(m.end),
          location: m.location,
          type: m.scheduleType,
          startDate: m.startDate,
          endDate: m.endDate,
          instructorIds: m.instructors.map((n) => ids.get(n)),
        })),
      ),
    );
    await tx.query(
      `insert into planner.section_meetings (institution, term_code, crn, meeting_idx, day, start_time, end_time, location, schedule_type,
         start_date, end_date, instructor_ids)
       select $1, $2, x.crn, x.idx, x.day, x.start::time, x."end"::time, x.location, x.type, x."startDate"::date, x."endDate"::date, x."instructorIds"
       from jsonb_to_recordset($3::jsonb) as x(crn text, idx smallint, day text, start text, "end" text, location text, type text,
         "startDate" text, "endDate" text, "instructorIds" bigint[])`,
      [inst, code, JSON.stringify(meetingRows)],
    );

    await tx.query(
      `insert into planner.link_rules (institution, term_code, course_key, components, pairs, basis)
       select $1, $2, x."courseKey", x.components, x.pairs, x.basis
       from jsonb_to_recordset($3::jsonb) as x("courseKey" text, components text[], pairs jsonb, basis text)`,
      [inst, code, JSON.stringify(snap.linkRules)],
    );

    await tx.query(`update planner.terms set source = $3, source_url = $4, fetched_at = $5 where institution = $1 and code = $2`, [
      inst,
      code,
      snap.source,
      snap.sourceUrl,
      snap.fetchedAt,
    ]);
  });
}

/** Load one term's full catalog from Postgres. */
export async function loadTermSnapshot(db: Db, institution: Institution, termCode: string): Promise<CatalogSnapshot | null> {
  const [t] = await db.query<{ code: string; name: string; view_only: boolean | null; source: string | null; source_url: string | null; fetched_at: Date | null }>(
    `select code, name, view_only, source, source_url, fetched_at from planner.terms where institution = $1 and code = $2`,
    [institution, termCode],
  );
  if (!t || !t.fetched_at) return null;

  const courses = await db.query<{ course_key: string; subject: string; number: string; title: string; credits: string | null; attributes: string[] }>(
    `select course_key, subject, number, title, credits, attributes from planner.courses where institution = $1 and term_code = $2 order by course_key`,
    [institution, termCode],
  );
  const sectionRows = await db.query<Record<string, unknown>>(
    `select s.*, coalesce((select array_agg(i.name order by si.position) from planner.section_instructors si
        join planner.instructors i on i.id = si.instructor_id
        where si.institution = s.institution and si.term_code = s.term_code and si.crn = s.crn), '{}') as instructor_names
     from planner.sections s where s.institution = $1 and s.term_code = $2 order by s.course_key, s.section`,
    [institution, termCode],
  );
  const meetingRows = await db.query<{
    crn: string; meeting_idx: number; day: Day | null; start_min: number | null; end_min: number | null; location: string | null;
    schedule_type: string; start_date: string | null; end_date: string | null; instructor_names: string[];
  }>(
    `select m.crn, m.meeting_idx, m.day,
        (extract(hour from m.start_time) * 60 + extract(minute from m.start_time))::int as start_min,
        (extract(hour from m.end_time) * 60 + extract(minute from m.end_time))::int as end_min,
        m.location, m.schedule_type, to_char(m.start_date, 'YYYY-MM-DD') as start_date, to_char(m.end_date, 'YYYY-MM-DD') as end_date,
        coalesce((select array_agg(i.name order by array_position(m.instructor_ids, i.id)) from planner.instructors i where i.id = any(m.instructor_ids)), '{}') as instructor_names
     from planner.section_meetings m where m.institution = $1 and m.term_code = $2
     order by m.crn, m.meeting_idx, array_position(array['M','T','W','R','F','S','U'], m.day::text)`,
    [institution, termCode],
  );
  const rules = await db.query<{ course_key: string; components: string[]; pairs: Record<string, string[]> | null; basis: LinkRule['basis'] }>(
    `select course_key, components, pairs, basis from planner.link_rules where institution = $1 and term_code = $2 order by course_key`,
    [institution, termCode],
  );

  const meetingsByCrn = new Map<string, Meeting[]>();
  for (const r of meetingRows) {
    const list = meetingsByCrn.get(r.crn) ?? [];
    let m = list[r.meeting_idx];
    if (!m) {
      m = { days: [], start: r.start_min, end: r.end_min, location: r.location, scheduleType: r.schedule_type, startDate: r.start_date, endDate: r.end_date, instructors: r.instructor_names };
      list[r.meeting_idx] = m;
    }
    if (r.day) m.days.push(r.day);
    meetingsByCrn.set(r.crn, list);
  }
  const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));
  const sections: Section[] = sectionRows.map((r) => {
    const crn = String(r.crn);
    const [subject, number] = String(r.course_key).split(' ');
    return {
      id: `${termCode}:${crn}`,
      termCode,
      crn,
      subject: subject!,
      courseNumber: number!,
      courseKey: String(r.course_key),
      section: String(r.section),
      title: String(r.title),
      scheduleType: String(r.schedule_type),
      credits: num(r.credits),
      attributes: r.attributes as string[],
      levels: r.levels as string[],
      campus: (r.campus as string | null) ?? null,
      instructionalMethod: (r.instructional_method as string | null) ?? null,
      meetings: (meetingsByCrn.get(crn) ?? []).filter(Boolean),
      instructors: r.instructor_names as string[],
      seats:
        r.seats_capacity === null
          ? null
          : {
              capacity: Number(r.seats_capacity),
              enrolled: Number(r.seats_enrolled),
              remaining: Number(r.seats_remaining),
              waitlistCapacity: num(r.waitlist_capacity),
              waitlistEnrolled: num(r.waitlist_enrolled),
            },
      restrictions: r.restrictions as string[],
      updatedAt: r.updated_at ? new Date(r.updated_at as string).toISOString() : null,
    };
  });
  sections.sort(compareSections);
  return {
    institution,
    source: t.source ?? '',
    sourceUrl: t.source_url ?? '',
    term: { code: t.code, name: t.name, viewOnly: t.view_only },
    fetchedAt: new Date(t.fetched_at).toISOString(),
    courses: courses.map<Course>((c) => ({
      key: c.course_key,
      subject: c.subject,
      number: c.number,
      title: c.title,
      credits: num(c.credits),
      attributes: c.attributes,
    })),
    sections,
    linkRules: rules.map((r) => ({ courseKey: r.course_key, components: r.components, basis: r.basis, ...(r.pairs ? { pairs: r.pairs } : {}) })),
  };
}

/**
 * Postgres-backed catalog. Each term is loaded once and cached in memory per
 * server instance (catalog data changes only when ingestion runs).
 */
export class PostgresCatalog implements CatalogRepository {
  private cache = new Map<string, { at: number; value: Promise<MemoryCatalog | null> }>();
  private termsCache: { at: number; value: Promise<TermInfo[]> } | null = null;

  constructor(
    private readonly db: Db,
    private readonly ttlMs = 10 * 60_000,
  ) {}

  /** Drop cached terms, e.g. right after an ingestion run in this instance. */
  invalidate() {
    this.cache.clear();
    this.termsCache = null;
  }

  private fresh(at: number) {
    return Date.now() - at < this.ttlMs;
  }

  async listTerms(institution?: Institution): Promise<TermInfo[]> {
    if (!this.termsCache || !this.fresh(this.termsCache.at)) {
      const value = this.db
        .query<{ institution: Institution; code: string; name: string; view_only: boolean | null; source: string | null; source_url: string | null; fetched_at: Date | null }>(
          `select institution, code, name, view_only, source, source_url, fetched_at from planner.terms order by institution, code desc`,
        )
        .then((rows) =>
          rows.map((r) => ({
            institution: r.institution,
            code: r.code,
            name: r.name,
            viewOnly: r.view_only,
            source: r.source,
            sourceUrl: r.source_url,
            fetchedAt: r.fetched_at ? new Date(r.fetched_at).toISOString() : null,
          })),
        );
      this.termsCache = { at: Date.now(), value };
      value.catch(() => (this.termsCache = null));
    }
    const all = await this.termsCache.value;
    return all.filter((t) => !institution || t.institution === institution);
  }

  async getTerm(institution: Institution, termCode: string) {
    return (await this.listTerms(institution)).find((t) => t.code === termCode) ?? null;
  }

  private async term(institution: Institution, termCode: string): Promise<MemoryCatalog | null> {
    const key = `${institution}:${termCode}`;
    const hit = this.cache.get(key);
    if (hit && this.fresh(hit.at)) return hit.value;
    const value = loadTermSnapshot(this.db, institution, termCode).then((s) => (s ? MemoryCatalog.fromSnapshot(s) : null));
    this.cache.set(key, { at: Date.now(), value });
    value.catch(() => this.cache.delete(key));
    return value;
  }

  async searchCourses(institution: Institution, termCode: string, query: string, filters: SectionFilters, limit?: number) {
    return (await this.term(institution, termCode))?.searchCourses(institution, termCode, query, filters, limit) ?? [];
  }
  async getCourse(institution: Institution, termCode: string, courseKey: string) {
    return (await this.term(institution, termCode))?.getCourse(institution, termCode, courseKey) ?? null;
  }
  async getSections(institution: Institution, termCode: string, courseKeys: string[]) {
    return (await this.term(institution, termCode))?.getSections(institution, termCode, courseKeys) ?? [];
  }
  async getSectionsByCrn(institution: Institution, termCode: string, crns: string[]) {
    return (await this.term(institution, termCode))?.getSectionsByCrn(institution, termCode, crns) ?? [];
  }
  async getLinkRules(institution: Institution, termCode: string, courseKeys: string[]) {
    return (await this.term(institution, termCode))?.getLinkRules(institution, termCode, courseKeys) ?? [];
  }
  /**
   * One query across loaded terms instead of loading every term into memory: the terms table drives
   * it, so each term is one probe of the (institution, term_code, course_key) index.
   */
  async courseOfferings(institution: Institution, courseKey: string): Promise<CourseOffering[]> {
    const rows = await this.db.query<{ term_code: string; sections: number; section_codes: string[]; titles: string[]; instructors: string[] }>(
      `select s.term_code, count(distinct s.crn)::int as sections, array_agg(distinct s.section) as section_codes,
          array_agg(distinct s.title) as titles, coalesce(array_agg(distinct i.name) filter (where i.name is not null), '{}') as instructors
       from planner.terms t
       join planner.sections s on s.institution = t.institution and s.term_code = t.code and s.course_key = $2
       left join planner.section_instructors si on si.institution = s.institution and si.term_code = s.term_code and si.crn = s.crn
       left join planner.instructors i on i.id = si.instructor_id
       where t.institution = $1 and t.fetched_at is not null
       group by s.term_code order by s.term_code desc`,
      [institution, courseKey],
    );
    const natural = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true });
    return rows.map((r) => ({
      termCode: r.term_code,
      sections: r.sections,
      sectionCodes: [...r.section_codes].sort(natural),
      instructors: [...r.instructors].sort(natural),
      titles: [...r.titles].sort(natural),
    }));
  }
}
