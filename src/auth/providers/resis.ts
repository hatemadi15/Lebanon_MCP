import { Hono } from 'hono';
import type { AuthProvider, PendingAuthorization } from '../types.js';

/**
 * Resis sign-in — NOT IMPLEMENTED (stub).
 *
 * Resis (resis.org) has no API or OAuth today. Its author has offered to
 * discuss API access; nothing may be built against Resis until an official
 * method is agreed. In particular this provider must never:
 *   - ask for, receive, store or forward a Resis password, or
 *   - scrape resis.org.
 *
 * TODO(resis): once Resis offers OAuth 2.0 (authorization code + PKCE):
 *   1. renderStart(): a "Continue with Resis" button linking to
 *      /auth/resis/start?ar=<pending id>.
 *   2. GET /auth/resis/start: redirect to Resis's authorization endpoint with
 *      our registered client_id, PKCE S256, state bound to the pending
 *      authorization request (and this browser's binding cookie).
 *   3. GET /auth/resis/callback: verify state, exchange the code at Resis's
 *      token endpoint, read the Resis user id, store the Resis access/refresh
 *      tokens encrypted (src/security/crypto.ts encrypt(), key
 *      TOKEN_ENCRYPTION_KEY) in a new planner.linked_accounts table under
 *      row-level security, then call host.complete(c, pendingId,
 *      { kind: 'external', provider: 'resis', externalId }).
 *   4. Add Resis-backed tools (e.g. get_resis_schedules) that use the stored
 *      token server-side; never expose it to the AI client.
 *   5. delete_my_data must also revoke the Resis token and delete the row.
 * See README "How Resis integration would plug in".
 */
export class ResisAuthProvider implements AuthProvider {
  readonly id = 'resis';
  readonly label = 'Resis';
  readonly enabled = false;

  renderStart(_p: PendingAuthorization): string {
    return '';
  }

  routes(): Hono {
    const app = new Hono();
    app.all('*', (c) => c.json({ error: 'not_implemented', error_description: 'Resis sign-in is not available yet.' }, 501));
    return app;
  }
}
