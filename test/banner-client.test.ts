import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { BannerClient, RobotsDisallowedError, robotsAllows } from '../src/sources/banner/client.js';
import { ingestBannerTerm } from '../src/ingest/banner.js';
import { raw } from './helpers.js';

const AUB_ROBOTS = 'User-agent: *\nDisallow: /\n';

function fakeBanner(robots: string) {
  const calls: { url: string; ua: string | null; at: number }[] = [];
  let clock = 0;
  const fetchImpl = (async (input: string | URL, init?: RequestInit) => {
    const url = String(input);
    calls.push({ url, ua: new Headers(init?.headers).get('user-agent'), at: clock });
    if (url.endsWith('/robots.txt')) return new Response(robots);
    if (url.includes('p_disp_dyn_sched')) return new Response(raw('terms.html'));
    if (url.includes('p_proc_term_date')) return new Response(raw('search-form.html'));
    if (url.includes('p_get_crse_unsec')) {
      const subj = new URLSearchParams(String(init?.body)).getAll('sel_subj').find((s) => s !== 'dummy');
      return new Response(subj === 'MATH' ? raw('listing-MATH-201.html') : '<html></html>');
    }
    return new Response('not found', { status: 404 });
  }) as typeof fetch;
  const opts = {
    baseUrl: 'https://banner.example.edu/pls/weba',
    userAgent: 'TestBot/1.0 (+contact)',
    minDelayMs: 2000,
    cacheDir: mkdtempSync(join(tmpdir(), 'banner-cache-')),
    fetchImpl,
    sleep: async (ms: number) => {
      clock += ms;
    },
    now: () => clock,
  };
  return { calls, opts };
}

describe('robots.txt handling', () => {
  it('evaluates groups and longest-match rules', () => {
    expect(robotsAllows(AUB_ROBOTS, 'TestBot/1.0', '/pls/weba/x')).toBe(false);
    expect(robotsAllows('User-agent: *\nDisallow: /search/\n', 'TestBot/1.0', '/pls/weba/x')).toBe(true);
    expect(robotsAllows('User-agent: testbot\nAllow: /pls/\nUser-agent: *\nDisallow: /\n', 'TestBot/1.0', '/pls/weba/x')).toBe(true);
    expect(robotsAllows('', 'TestBot/1.0', '/anything')).toBe(true);
  });

  it('refuses to fetch when robots.txt disallows and no permission is recorded', async () => {
    const { calls, opts } = fakeBanner(AUB_ROBOTS);
    const client = new BannerClient(opts);
    await expect(client.page('bwckschd.p_disp_dyn_sched')).rejects.toBeInstanceOf(RobotsDisallowedError);
    expect(calls.map((c) => c.url)).toEqual(['https://banner.example.edu/robots.txt']);
  });
});

describe('polite ingestion', () => {
  it('identifies itself, paces requests and caches responses', async () => {
    const { calls, opts } = fakeBanner('User-agent: *\nDisallow: /private/\n');
    const client = new BannerClient(opts);
    const { snapshot } = await ingestBannerTerm(client, { termCode: '202710', subjects: ['MATH', 'EECE'] });
    expect(snapshot.sections.filter((s) => s.courseKey === 'MATH 201')).toHaveLength(48);
    expect(snapshot.linkRules.map((r) => r.courseKey)).toEqual(['MATH 201']);
    expect(calls.every((c) => c.ua === 'TestBot/1.0 (+contact)')).toBe(true);
    for (let i = 1; i < calls.length; i++) expect(calls[i]!.at - calls[i - 1]!.at).toBeGreaterThanOrEqual(2000);

    // Second run with the same cache: no new network requests.
    const before = calls.length;
    await ingestBannerTerm(new BannerClient(opts), { termCode: '202710', subjects: ['MATH', 'EECE'] });
    expect(calls.length).toBe(before);
  });
});
