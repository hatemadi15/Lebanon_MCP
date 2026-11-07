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
