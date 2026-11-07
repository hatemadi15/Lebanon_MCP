import { Hono, type Context } from 'hono';
import type { Db } from '../../data/db.js';
import { escapeHtml, icon, orList } from '../../http/pages.js';
import { hmac, randomOtp, randomToken, safeEqual, sha256 } from '../../security/crypto.js';
import type { RateLimiter } from '../../security/rate-limit.js';
import type { AuthProvider, EmailSender, PendingAuthorization, ProviderHost } from '../types.js';

const LINK_TTL_SEC = 10 * 60;
const MAX_CODE_ATTEMPTS = 5;

export interface MagicLinkOptions {
  db: Db;
  email: EmailSender;
  rateLimiter: RateLimiter;
  hashSecret: string;
  baseUrl: string;
  /** Exact e-mail domains allowed to sign in, e.g. ["mail.aub.edu", "aub.edu.lb"]. */
  allowedDomains: string[];
  /** The address sign-in e-mails come from, named in the "check your Junk folder" hint. */
  senderAddress?: string;
}

export function normalizeEmail(raw: string): { email: string; domain: string } | null {
  const email = raw.trim().toLowerCase();
  if (email.length > 254) return null;
  const m = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@([a-z0-9-]+(?:\.[a-z0-9-]+)+)$/.exec(email);
  return m ? { email, domain: m[1]! } : null;
}

/**
 * Passwordless sign-in to a university e-mail address.
 *
 * The e-mail contains a link and a 6-digit code. Both only work in the browser
 * that started the sign-in (a secret cookie binds them), which stops someone
 * from starting a sign-in with your address and harvesting the result. The
 * link opens a confirmation page and only a button press (POST) completes it,
 * because mail security scanners (e.g. Outlook Safe Links) pre-fetch links.
 * E-mail addresses are never stored, only keyed hashes.
 */
export class MagicLinkProvider implements AuthProvider {
  readonly id = 'magic-link';
  readonly label = 'University e-mail';

  constructor(private readonly o: MagicLinkOptions) {}

  get enabled() {
    return this.o.email.configured && this.o.allowedDomains.length > 0;
  }

  renderStart(p: PendingAuthorization, prefill = ''): string {
    return `<form method="post" action="/auth/magic-link/start">
<input type="hidden" name="ar" value="${escapeHtml(p.id)}">
<label for="email">University email</label>
<input id="email" name="email" type="email" inputmode="email" autocomplete="email" autocapitalize="none" spellcheck="false" required maxlength="254" placeholder="you@${escapeHtml(this.o.allowedDomains[0] ?? 'university.edu')}"${prefill ? ` value="${escapeHtml(prefill)}"` : ''}>
<button type="submit" data-busy="Sending…">Send me a code</button>
<p class="hint">Use your ${this.domainList()} address. No password needed.</p>
</form>`;
  }

  private domainList() {
    return orList(this.o.allowedDomains.map((d) => '@' + escapeHtml(d)));
  }

  private junkNote() {
    const from = this.o.senderAddress ? ` It comes from <strong>${escapeHtml(this.o.senderAddress)}</strong>.` : '';
    return `<div class="note">${icon('mail')}<span>Not in your inbox? Check your Junk or Spam folder.${from}</span></div>`;
  }

  /** Step 2: enter the code. `email` is only known right after sending (it is never stored). */
  private codePage(arId: string, o: { email?: string; error?: string } = {}) {
    const sentTo = o.email ? `We sent a 6-digit code to <strong>${escapeHtml(o.email)}</strong>.` : 'We sent a 6-digit code to your university email.';
    return `<p class="eyebrow">Step 2 of 2</p>
<h1>Check your email</h1>
<p>${sentTo} Enter it below, or open the link in the email on this browser.</p>
<form method="post" action="/auth/magic-link/code">
<input type="hidden" name="ar" value="${escapeHtml(arId)}">
${o.error ? `<div class="alert" role="alert">${icon('alert')}<span>${escapeHtml(o.error)}</span></div>` : ''}
<label for="code">6-digit code</label>
<input id="code" class="code" name="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" required autofocus>
<button type="submit" data-busy="Signing in…">Sign in</button>
<p class="hint">The code works for 10 minutes, and only in this browser.</p>
</form>
${this.junkNote()}`;
  }

  routes(host: ProviderHost): Hono {
    const app = new Hono();
    const { db } = this.o;
    const ip = (c: Context) => c.req.header('x-real-ip') ?? c.req.header('x-forwarded-for')?.split(',')[0]?.trim() ?? 'unknown';
    const over = async (key: string, limit: number, windowSec: number) => !(await this.o.rateLimiter.hit(key, limit, windowSec)).allowed;
    const expired = (c: Context) =>
      host.page(
        c,
        'Sign-in expired',
        `<div class="status bad">${icon('clock')}</div>
<h1>This sign-in can't continue here</h1>
<p>Codes and links only work in the browser where you started, and only for 10 minutes.</p>
<p>Go back to that window and enter the code from the email, or start again from Claude or ChatGPT.</p>`,
        400,
      );
    const slowDown = (c: Context) =>
      host.page(
        c,
        'Slow down',
        `<div class="status bad">${icon('clock')}</div>
<h1>Slow down a little</h1>
<p>Too many tries. Wait a few minutes, then start again from Claude or ChatGPT.</p>`,
        429,
      );

    app.post('/start', async (c) => {
      const form = await c.req.parseBody();
      const arId = String(form.ar ?? '');
      const pending = await host.getPending(c, arId);
      if (!pending) return expired(c);
      // Per network, generously: students on campus Wi-Fi share a few public addresses. The limit
      // per e-mail address below is what stops an inbox from being flooded.
      if (await over(host.bucket('ml-start-ip', ip(c)), 150, 900)) return slowDown(c);

      const parsed = normalizeEmail(String(form.email ?? ''));
      if (!parsed || !this.o.allowedDomains.includes(parsed.domain)) {
        return host.page(
          c,
          'Sign in',
          `<p class="eyebrow">Step 1 of 2</p>
<h1>Use your university email</h1>
<div class="alert" role="alert">${icon('alert')}<span>That address can't sign in. Personal addresses like Gmail won't work.</span></div>
${this.renderStart(pending, String(form.email ?? '').trim().slice(0, 254))}`,
          400,
        );
      }
      const emailHash = hmac(this.o.hashSecret, parsed.email);
      if (await over(host.bucket('ml-start-email', emailHash.toString('base64')), 3, 900))
        return host.page(
          c,
          'Check your inbox',
          `<div class="status">${icon('mail')}</div>
<h1>Check your inbox</h1>
<p>We've already sent a code to this address. Use the newest email, or try again in 15 minutes.</p>
${this.junkNote()}`,
          429,
        );

      const token = randomToken(32);
      const otp = randomOtp();
      await db.query(
        `insert into planner.magic_links (authorization_request_id, email_hash, email_domain, link_token_hash, otp_hash, expires_at)
         values ($1, $2, $3, $4, $5, now() + make_interval(secs => $6))`,
        [arId, emailHash, parsed.domain, sha256(token), hmac(this.o.hashSecret, `${arId}:${otp}`), LINK_TTL_SEC],
      );
      const link = `${this.o.baseUrl}/auth/magic-link/verify?t=${token}`;
      try {
        await this.o.email.send({
          to: parsed.email,
          subject: 'Sign in to Lebanon Course Planner',
          text:
            `Your sign-in code is ${otp}\n\nOr open this link in the same browser where you started signing in:\n${link}\n\n` +
            `Requested by: ${pending.clientLabel}\nThe code and link expire in 10 minutes. If you did not request this, ignore this e-mail.`,
        });
      } catch {
        return host.page(
          c,
          'Email not sent',
          `<div class="status bad">${icon('alert')}</div>
<h1>We couldn't send the email</h1>
<p>Something went wrong on our side. Try again in a few minutes.</p>`,
          503,
        );
      }
      return host.page(c, 'Check your email', this.codePage(arId, { email: parsed.email }));
    });

    app.post('/code', async (c) => {
      const form = await c.req.parseBody();
      const arId = String(form.ar ?? '');
      const code = String(form.code ?? '').trim();
      const pending = await host.getPending(c, arId);
      if (!pending) return expired(c);
      // Per network, generously (shared campus addresses); each sign-in locks after a few wrong codes.
      if (await over(host.bucket('ml-code-ip', ip(c)), 300, 900)) return slowDown(c);
      const [ml] = await db.query<{ id: string; otp_hash: Buffer; attempts: number; email_hash: Buffer; email_domain: string }>(
        `update planner.magic_links set attempts = attempts + 1
         where id = (select id from planner.magic_links where authorization_request_id = $1 and consumed_at is null and expires_at > now()
                     order by created_at desc limit 1)
         returning id, otp_hash, attempts, email_hash, email_domain`,
        [arId],
      );
      if (!ml || ml.attempts > MAX_CODE_ATTEMPTS) return expired(c);
      if (!/^\d{6}$/.test(code) || !safeEqual(Buffer.from(ml.otp_hash), hmac(this.o.hashSecret, `${arId}:${code}`))) {
        const left = MAX_CODE_ATTEMPTS - ml.attempts;
        if (left <= 0) {
          return host.page(
            c,
            'Too many wrong codes',
            `<div class="status bad">${icon('alert')}</div>
<h1>Too many wrong codes</h1>
<p>This sign-in is now locked to keep your account safe. Start again from Claude or ChatGPT.</p>`,
            400,
          );
        }
        return host.page(c, 'Wrong code', this.codePage(arId, { error: `That code didn't match. ${left} ${left === 1 ? 'try' : 'tries'} left.` }), 400);
      }
      await db.query(`update planner.magic_links set consumed_at = now() where id = $1`, [ml.id]);
      return host.complete(c, arId, { kind: 'email', emailHash: Buffer.from(ml.email_hash), emailDomain: ml.email_domain });
    });

    // GET never signs anyone in: link scanners fetch URLs from e-mails.
    app.get('/verify', async (c) => {
      const t = c.req.query('t') ?? '';
      if (!/^[A-Za-z0-9_-]{20,100}$/.test(t)) return expired(c);
      return host.page(
        c,
        'Confirm sign-in',
        `<p class="eyebrow">Almost done</p>
<h1>Finish signing in</h1>
<p>Press the button to finish signing in on this browser.</p>
<form method="post" action="/auth/magic-link/verify"><input type="hidden" name="t" value="${escapeHtml(t)}">
<button type="submit" data-busy="Signing in…">Sign in</button></form>
<p class="hint">This extra step stops email security scanners from using your link.</p>`,
      );
    });

    app.post('/verify', async (c) => {
      const t = String((await c.req.parseBody()).t ?? '');
      if (!/^[A-Za-z0-9_-]{20,100}$/.test(t)) return expired(c);
      const [ml] = await db.query<{ id: string; authorization_request_id: string; email_hash: Buffer; email_domain: string }>(
        `select id, authorization_request_id, email_hash, email_domain from planner.magic_links
         where link_token_hash = $1 and consumed_at is null and expires_at > now()`,
        [sha256(t)],
      );
      if (!ml) return expired(c);
      // Must be the browser that started the flow.
      if (!(await host.getPending(c, ml.authorization_request_id))) return expired(c);
      const [claimed] = await db.query(`update planner.magic_links set consumed_at = now() where id = $1 and consumed_at is null returning 1`, [ml.id]);
      if (!claimed) return expired(c);
      return host.complete(c, ml.authorization_request_id, { kind: 'email', emailHash: Buffer.from(ml.email_hash), emailDomain: ml.email_domain });
    });

    return app;
  }
}
