import { describe, expect, it } from 'vitest';
import { ResendEmailSender } from '../src/auth/email.js';
import { loadConfig } from '../src/config.js';

describe('Resend email sender', () => {
  it('posts a plain-text email with the key in the header and a User-Agent', async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const sender = new ResendEmailSender('re_test_key', 'Planner <signin@mail.example.com>', (async (url: string | URL, init?: RequestInit) => {
      calls.push({ url: String(url), init: init! });
      return Response.json({ id: 'abc' });
    }) as typeof fetch);
    await sender.send({ to: 'student@mail.aub.edu', subject: 'Sign in', text: 'code 123456' });
    expect(calls[0]!.url).toBe('https://api.resend.com/emails');
    const h = new Headers(calls[0]!.init.headers);
    expect(h.get('authorization')).toBe('Bearer re_test_key');
    expect(h.get('user-agent')).toMatch(/LebanonCoursePlanner/);
    expect(JSON.parse(String(calls[0]!.init.body))).toEqual({ from: 'Planner <signin@mail.example.com>', to: ['student@mail.aub.edu'], subject: 'Sign in', text: 'code 123456' });
  });

  it('fails without leaking the recipient or key', async () => {
    const sender = new ResendEmailSender('re_test_key', 'x@y.example', (async () => new Response('{"message":"bad"}', { status: 422 })) as typeof fetch);
    await expect(sender.send({ to: 'student@mail.aub.edu', subject: 's', text: 't' })).rejects.toThrow(/^Resend returned HTTP 422$/);
  });

  it('requires a key and sender when selected', () => {
    expect(() => loadConfig({ EMAIL_TRANSPORT: 'resend' } as NodeJS.ProcessEnv)).toThrow(/RESEND_API_KEY and EMAIL_FROM/);
    expect(() => loadConfig({ EMAIL_TRANSPORT: 'resend', RESEND_API_KEY: 'k', EMAIL_FROM: 'a@b.example' } as NodeJS.ProcessEnv)).not.toThrow();
  });
});

describe('Postgres TLS options', async () => {
  const { pgConnectionOptions } = await import('../src/data/db.js');
  it('verifies certificates by default and strips sslmode from the URL', () => {
    const o = pgConnectionOptions('postgresql://u:p@aws-0-eu-central-1.pooler.supabase.com:6543/postgres?sslmode=require');
    expect(o.connectionString).toBe('postgresql://u:p@aws-0-eu-central-1.pooler.supabase.com:6543/postgres');
    expect(o.ssl).toMatchObject({ rejectUnauthorized: true });
    expect((o.ssl as { ca: string[] }).ca.some((c) => c.includes('BEGIN CERTIFICATE'))).toBe(true);
    expect(pgConnectionOptions('postgresql://localhost/x', 'disable').ssl).toBe(false);
  });
});

describe('production config', () => {
  it('needs HASH_SECRET only when a database is configured', () => {
    const base = { NODE_ENV: 'production', PUBLIC_BASE_URL: 'https://planner.example' };
    expect(() => loadConfig(base as NodeJS.ProcessEnv)).not.toThrow();
    expect(() => loadConfig({ ...base, DATABASE_URL: 'postgresql://x' } as NodeJS.ProcessEnv)).toThrow(/HASH_SECRET/);
    expect(() => loadConfig({ ...base, PUBLIC_BASE_URL: 'http://planner.example' } as NodeJS.ProcessEnv)).toThrow(/https/);
  });
});

describe('Resend key alias', () => {
  it('accepts RESIS_MCP_RESEND when RESEND_API_KEY is absent', () => {
    const c = loadConfig({ EMAIL_TRANSPORT: 'resend', EMAIL_FROM: 'a@b.example', RESIS_MCP_RESEND: 're_x' } as NodeJS.ProcessEnv);
    expect(c.RESEND_API_KEY).toBe('re_x');
    expect(loadConfig({ RESEND_API_KEY: 're_main', RESIS_MCP_RESEND: 're_alias' } as NodeJS.ProcessEnv).RESEND_API_KEY).toBe('re_main');
  });
});

describe('senderAddressOf', () => {
  it('takes the bare address out of a From header', async () => {
    const { senderAddressOf } = await import('../src/auth/email.js');
    expect(senderAddressOf('Lebanon Course Planner <signin@planner.purpigal.com>')).toBe('signin@planner.purpigal.com');
    expect(senderAddressOf(' signin@planner.purpigal.com ')).toBe('signin@planner.purpigal.com');
    expect(senderAddressOf('')).toBeUndefined();
    expect(senderAddressOf(undefined)).toBeUndefined();
  });
});
