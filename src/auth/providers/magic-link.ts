import { Hono, type Context } from 'hono';
import type { Db } from '../../data/db.js';
import { escapeHtml } from '../../http/pages.js';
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

  renderStart(p: PendingAuthorization): string {
    return `<form method="post" action="/auth/magic-link/start">
<input type="hidden" name="ar" value="${escapeHtml(p.id)}">
<label for="email">University e-mail</label>
<input id="email" name="email" type="email" autocomplete="email" required maxlength="254" placeholder="you@${escapeHtml(this.o.allowedDomains[0] ?? 'university.edu')}">
<button type="submit">E-mail me a sign-in link</button>
<p class="small">Allowed: ${this.o.allowedDomains.map((d) => '@' + escapeHtml(d)).join(', ')}. No password needed.</p>
</form>`;
  }

  private codeForm(arId: string, error?: string) {
    return `<form method="post" action="/auth/magic-link/code">
<input type="hidden" name="ar" value="${escapeHtml(arId)}">
<label for="code">6-digit code</label>
<input id="code" name="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" required>
${error ? `<p class="err">${escapeHtml(error)}</p>` : ''}
<button type="submit">Continue</button></form>`;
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
        `<h1>This sign-in can't continue here</h1><p>Sign-in links and codes only work in the same browser where you started, for 10 minutes.
Go back to that window and type the 6-digit code from the e-mail, or start again from Claude or ChatGPT.</p>`,
        400,
      );

    app.post('/start', async (c) => {
      const form = await c.req.parseBody();
      const arId = String(form.ar ?? '');
      const pending = await host.getPending(c, arId);
      if (!pending) return expired(c);
      if (await over(host.bucket('ml-start-ip', ip(c)), 10, 900))
        return host.page(c, 'Slow down', '<h1>Too many attempts</h1><p>Please wait a few minutes.</p>', 429);

      const parsed = normalizeEmail(String(form.email ?? ''));
      if (!parsed || !this.o.allowedDomains.includes(parsed.domain)) {
        return host.page(
          c,
          'Sign in',
          `<h1>Use your university e-mail</h1><p class="err">Only ${this.o.allowedDomains.map((d) => '@' + escapeHtml(d)).join(', ')} addresses can sign in.</p>${this.renderStart(pending)}`,
          400,
        );
      }
      const emailHash = hmac(this.o.hashSecret, parsed.email);
      if (await over(host.bucket('ml-start-email', emailHash.toString('base64')), 3, 900))
        return host.page(c, 'Check your inbox', '<h1>We already sent you a link</h1><p>Please use the most recent e-mail, or wait 15 minutes.</p>', 429);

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
        return host.page(c, 'Error', '<h1>We could not send the e-mail</h1><p>Please try again later.</p>', 503);
      }
      return host.page(
        c,
        'Check your e-mail',
        `<h1>Check your e-mail</h1><p>We sent a sign-in link and a 6-digit code to <strong>${escapeHtml(parsed.email)}</strong>.
Open the link in this browser, or enter the code here.</p>${this.codeForm(arId)}`,
      );
    });

    app.post('/code', async (c) => {
      const form = await c.req.parseBody();
      const arId = String(form.ar ?? '');
      const code = String(form.code ?? '').trim();
      const pending = await host.getPending(c, arId);
      if (!pending) return expired(c);
      if (await over(host.bucket('ml-code-ip', ip(c)), 20, 900)) return host.page(c, 'Slow down', '<h1>Too many attempts</h1>', 429);
      const [ml] = await db.query<{ id: string; otp_hash: Buffer; attempts: number; email_hash: Buffer; email_domain: string }>(
        `update planner.magic_links set attempts = attempts + 1
         where id = (select id from planner.magic_links where authorization_request_id = $1 and consumed_at is null and expires_at > now()
                     order by created_at desc limit 1)
         returning id, otp_hash, attempts, email_hash, email_domain`,
        [arId],
      );
      if (!ml || ml.attempts > MAX_CODE_ATTEMPTS) return expired(c);
      if (!/^\d{6}$/.test(code) || !safeEqual(Buffer.from(ml.otp_hash), hmac(this.o.hashSecret, `${arId}:${code}`))) {
        return host.page(c, 'Wrong code', `<h1>That code didn't match</h1>${this.codeForm(arId, `${MAX_CODE_ATTEMPTS - ml.attempts} attempt(s) left.`)}`, 400);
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
        `<h1>Finish signing in</h1><form method="post" action="/auth/magic-link/verify"><input type="hidden" name="t" value="${escapeHtml(t)}">
<button type="submit">Continue</button></form>`,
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
