import type { Context, Hono } from 'hono';

/** A person proven by an AuthProvider. Only hashes / opaque ids, never raw e-mails or passwords. */
export type VerifiedIdentity =
  | { kind: 'email'; emailHash: Buffer; emailDomain: string }
  /** Reserved for a future Resis integration (see ResisAuthProvider). */
  | { kind: 'external'; provider: string; externalId: string };

export interface PendingAuthorization {
  id: string;
  clientId: string;
  /** What the consent screen names as the requesting app (CIMD: the client_id host). */
  clientLabel: string;
  redirectUri: string;
  scope: string;
  expiresAt: Date;
}

/** What the authorization server offers to sign-in providers. */
export interface ProviderHost {
  /** The pending request, if it exists, is unexpired, unconsumed, and belongs to this browser. */
  getPending(c: Context, id: string): Promise<PendingAuthorization | null>;
  /** Finish the OAuth flow for a verified person: issue the code and redirect back to the client. */
  complete(c: Context, pendingId: string, identity: VerifiedIdentity): Promise<Response>;
  /** Render an HTML page in the server's style. */
  page(c: Context, title: string, bodyHtml: string, status?: number): Response;
  /** Hash a client IP or similar low-entropy value for rate-limit buckets. */
  bucket(kind: string, value: string): string;
}

/**
 * A way for a person to prove who they are during /authorize. Providers are
 * pluggable: magic-link e-mail sign-in today, Resis once an official method
 * exists. No provider may ever collect a password.
 */
export interface AuthProvider {
  readonly id: string;
  readonly label: string;
  readonly enabled: boolean;
  /** HTML fragment shown on the sign-in page for a pending request. */
  renderStart(pending: PendingAuthorization): string;
  /** Provider routes, mounted at /auth/<id>. */
  routes(host: ProviderHost): Hono;
}

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
}

export interface EmailSender {
  readonly configured: boolean;
  send(msg: EmailMessage): Promise<void>;
}
