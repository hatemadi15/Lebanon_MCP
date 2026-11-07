import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { parseResisSemesters, RESIS_UNI_IDS, type ResisInstitution, type ResisSemester } from './parse.js';

/** What the ingester needs from Resis; implemented over HTTP and over saved files. */
export interface ResisSource {
  semesters(inst: ResisInstitution): Promise<ResisSemester[]>;
  semester(inst: ResisInstitution, code: string): Promise<unknown>;
  readonly requests: number;
}

export class ResisApiError extends Error {}

export interface ResisClientOptions {
  baseUrl: string;
  apiKey: string;
  minDelayMs: number;
  userAgent?: string;
  fetchImpl?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
  maxBytes?: number;
}

/**
 * Client for the Resis read-only API (https://resis.org/api/, 2026-11-07):
 * POST JSON `{ method: "listSemesters", uniId }` or
 * `{ method: "getSemester", uniId, semesterId }`, key in the `X-API-Key`
 * header, gzip responses. Limits: 5 requests/minute, 500/day.
 */
export class ResisClient implements ResisSource {
  private last = 0;
  requests = 0;
  private readonly fetchImpl: typeof fetch;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly now: () => number;

  constructor(private readonly o: ResisClientOptions) {
    if (!o.apiKey) throw new ResisApiError('RESIS_API_KEY is not set');
    this.fetchImpl = o.fetchImpl ?? fetch;
    this.sleep = o.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
    this.now = o.now ?? Date.now;
  }

  private async call(body: Record<string, string>): Promise<unknown> {
    const url = new URL(this.o.baseUrl);
    const what = Object.values(body).join(' ');
    for (let attempt = 0; attempt < 4; attempt++) {
      const wait = this.last + this.o.minDelayMs - this.now();
      if (wait > 0) await this.sleep(wait);
      this.last = this.now();
      this.requests++;
      let res: Response;
      try {
        res = await this.fetchImpl(url, {
          method: 'POST',
          headers: {
            'x-api-key': this.o.apiKey,
            'content-type': 'application/json',
            accept: 'application/json',
            'accept-encoding': 'gzip',
            'user-agent': this.o.userAgent ?? 'LebanonCoursePlanner/0.1 (MCP connector)',
          },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(60_000),
        });
      } catch {
        await this.sleep(5000 * 2 ** attempt);
        continue;
      }
      if (res.status === 401 || res.status === 403) throw new ResisApiError(`Resis rejected the API key (HTTP ${res.status})`);
      if (res.status === 429 || res.status >= 500) {
        const retryAfter = Number(res.headers.get('retry-after'));
        await this.sleep(Number.isFinite(retryAfter) && retryAfter > 0 ? Math.min(retryAfter, 300) * 1000 : 15_000 * 2 ** attempt);
        continue;
      }
      if (!res.ok) throw new ResisApiError(`Resis returned HTTP ${res.status} for ${what}`);
      const text = await res.text();
      if (text.length > (this.o.maxBytes ?? 50_000_000)) throw new ResisApiError('Resis response too large');
      try {
        return JSON.parse(text);
      } catch {
        throw new ResisApiError(`Resis returned invalid JSON for ${what}`);
      }
    }
    throw new ResisApiError(`Resis did not respond successfully for ${what}`);
  }

  async semesters(inst: ResisInstitution) {
    return parseResisSemesters(await this.call({ method: 'listSemesters', uniId: String(RESIS_UNI_IDS[inst]) }));
  }

  async semester(inst: ResisInstitution, code: string) {
    if (!/^\d{6}$/.test(code)) throw new ResisApiError('Invalid semester code');
    return this.call({ method: 'getSemester', uniId: String(RESIS_UNI_IDS[inst]), semesterId: code });
  }
}

/**
 * Reads saved Resis responses from a directory, for offline loads and tests:
 * `<uni>_semesters.json` plus `<uni>_<code>.json` or `<uni>_courses.json`.
 */
export class ResisFileSource implements ResisSource {
  requests = 0;
  constructor(private readonly dir: string) {}
  private read(name: string) {
    this.requests++;
    return JSON.parse(readFileSync(join(this.dir, name), 'utf8'));
  }
  async semesters(inst: ResisInstitution) {
    return parseResisSemesters(this.read(`${inst.toLowerCase()}_semesters.json`));
  }
  async semester(inst: ResisInstitution, code: string) {
    const uni = inst.toLowerCase();
    if (existsSync(join(this.dir, `${uni}_${code}.json`))) return this.read(`${uni}_${code}.json`);
    const all = this.read(`${uni}_courses.json`);
    const sem = (await this.semesters(inst)).find((s) => s.code === code);
    if (!sem || all.semester !== sem.name) throw new ResisApiError(`No saved data for ${inst} ${code}`);
    return all;
  }
}
