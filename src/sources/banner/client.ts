import { createHash } from 'node:crypto';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

/**
 * Polite HTTP client for Banner self-service pages.
 *
 * - Identifies itself with a descriptive User-Agent.
 * - Enforces a minimum delay between requests (one request at a time).
 * - Caches every response on disk so re-runs do not re-fetch.
 * - Reads robots.txt and refuses to fetch disallowed paths unless the
 *   operator records that written permission was obtained.
 */
export interface BannerClientOptions {
  baseUrl: string;
  userAgent: string;
  minDelayMs: number;
  cacheDir?: string;
  cacheTtlMs?: number;
  /**
   * Only set after the university has granted written permission for automated access.
   * The value is logged with each run for accountability.
   */
  robotsOverride?: string;
  fetchImpl?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
}

export class RobotsDisallowedError extends Error {}

export function robotsAllows(robotsTxt: string, userAgent: string, path: string): boolean {
  // Minimal robots.txt evaluation: the group for our UA token if present, else "*". Longest match wins.
  const token = userAgent.split('/')[0]!.toLowerCase();
  const groups: { agents: string[]; rules: { allow: boolean; path: string }[] }[] = [];
  let current: (typeof groups)[number] | null = null;
  let lastWasAgent = false;
  for (const rawLine of robotsTxt.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*/, '').trim();
    const m = /^([A-Za-z-]+)\s*:\s*(.*)$/.exec(line);
    if (!m) continue;
    const key = m[1]!.toLowerCase();
    const value = m[2]!.trim();
    if (key === 'user-agent') {
      if (!current || !lastWasAgent) {
        current = { agents: [], rules: [] };
        groups.push(current);
      }
      current.agents.push(value.toLowerCase());
      lastWasAgent = true;
    } else if ((key === 'allow' || key === 'disallow') && current) {
      if (value) current.rules.push({ allow: key === 'allow', path: value });
      lastWasAgent = false;
    } else lastWasAgent = false;
  }
  const group = groups.find((g) => g.agents.some((a) => a !== '*' && token.includes(a))) ?? groups.find((g) => g.agents.includes('*'));
  if (!group) return true;
  let best: { allow: boolean; path: string } | null = null;
  for (const r of group.rules) {
    const prefix = r.path.replace(/\*.*$/, '').replace(/\$$/, '');
    if (path.startsWith(prefix) && (!best || prefix.length > best.path.length)) best = { ...r, path: prefix };
  }
  return best ? best.allow : true;
}

export class BannerClient {
  private last = 0;
  private robots: string | null = null;
  private readonly fetchImpl: typeof fetch;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly now: () => number;
  requests = 0;
  readonly baseUrl: string;

  constructor(private readonly opts: BannerClientOptions) {
    this.baseUrl = opts.baseUrl.replace(/\/$/, '');
    this.fetchImpl = opts.fetchImpl ?? fetch;
    this.sleep = opts.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
    this.now = opts.now ?? Date.now;
  }

  private async pace() {
    const wait = this.last + this.opts.minDelayMs - this.now();
    if (wait > 0) await this.sleep(wait);
    this.last = this.now();
  }

  async checkRobots(path: string): Promise<void> {
    const origin = new URL(this.opts.baseUrl).origin;
    if (this.robots === null) {
      await this.pace();
      this.requests++;
      const res = await this.fetchImpl(`${origin}/robots.txt`, { headers: { 'user-agent': this.opts.userAgent } });
      this.robots = res.ok ? await res.text() : '';
    }
    if (!robotsAllows(this.robots, this.opts.userAgent, path)) {
      if (this.opts.robotsOverride) return;
      throw new RobotsDisallowedError(
        `robots.txt on ${origin} disallows ${path}. Automated access stays off until the university grants written permission ` +
          `(then set BANNER_ROBOTS_OVERRIDE to a reference for that permission).`,
      );
    }
  }

  private cachePath(key: string) {
    return join(this.opts.cacheDir ?? '.cache/banner', createHash('sha256').update(key).digest('hex') + '.html');
  }

  /** GET or form-POST a Banner page relative to baseUrl. */
  async page(path: string, form?: [string, string][]): Promise<string> {
    const url = `${this.baseUrl}/${path}`;
    const body = form ? new URLSearchParams(form).toString() : undefined;
    const key = `${url}\n${body ?? ''}`;
    const file = this.cachePath(key);
    try {
      const st = await stat(file);
      if (this.now() - st.mtimeMs < (this.opts.cacheTtlMs ?? 6 * 3600_000)) return await readFile(file, 'utf8');
    } catch {
      /* cache miss */
    }
    await this.checkRobots(new URL(url).pathname);
    let lastErr: unknown;
    for (let attempt = 0; attempt < 4; attempt++) {
      await this.pace();
      this.requests++;
      try {
        const res = await this.fetchImpl(url, {
          method: form ? 'POST' : 'GET',
          headers: { 'user-agent': this.opts.userAgent, ...(form ? { 'content-type': 'application/x-www-form-urlencoded' } : {}) },
          body,
        });
        if (res.status === 429 || res.status >= 500) throw new Error(`HTTP ${res.status}`);
        if (!res.ok) throw Object.assign(new Error(`HTTP ${res.status} for ${path}`), { fatal: true });
        const text = await res.text();
        await mkdir(this.opts.cacheDir ?? '.cache/banner', { recursive: true });
        await writeFile(file, text);
        return text;
      } catch (e) {
        if ((e as { fatal?: boolean }).fatal) throw e;
        lastErr = e;
        await this.sleep(2000 * 2 ** attempt); // 2s, 4s, 8s, 16s backoff
      }
    }
    throw lastErr;
  }
}
