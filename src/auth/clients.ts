import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { z } from 'zod';
import type { Db } from '../data/db.js';
import { randomToken } from '../security/crypto.js';

export interface OAuthClient {
  clientId: string;
  kind: 'dcr' | 'cimd';
  clientName: string | null;
  redirectUris: string[];
}

export class ClientError extends Error {
  constructor(
    readonly error: 'invalid_client' | 'invalid_client_metadata' | 'invalid_redirect_uri',
    message: string,
  ) {
    super(message);
  }
}

const isLoopbackHost = (h: string) => h === 'localhost' || h === '127.0.0.1' || h === '[::1]';

/** Redirect URIs must be https, or http on a loopback host (native apps, RFC 8252). No fragments. */
export function validRedirectUri(u: string): boolean {
  try {
    const url = new URL(u);
    if (url.hash) return false;
    if (url.protocol === 'https:') return true;
    return url.protocol === 'http:' && isLoopbackHost(url.hostname);
  } catch {
    return false;
  }
}

/** Exact match, except that loopback redirect URIs match on any port (RFC 8252 section 7.3). */
export function redirectUriMatches(requested: string, registered: string[]): boolean {
  if (registered.includes(requested)) return true;
  let r: URL;
  try {
    r = new URL(requested);
  } catch {
    return false;
  }
  if (r.protocol !== 'http:' || !isLoopbackHost(r.hostname)) return false;
  return registered.some((reg) => {
    try {
      const g = new URL(reg);
      return g.protocol === r.protocol && g.hostname === r.hostname && g.pathname === r.pathname && g.search === r.search;
    } catch {
      return false;
    }
  });
}

/** CIMD client ids are https URLs with a path component. */
export const isCimdClientId = (id: string) => {
  try {
    const u = new URL(id);
    return u.protocol === 'https:' && u.pathname.length > 1 && !u.hash && !u.username && !u.password;
  } catch {
    return false;
  }
};

function isPrivateAddress(ip: string): boolean {
  if (isIP(ip) === 6) {
    const l = ip.toLowerCase();
    if (l === '::1' || l === '::' || l.startsWith('fc') || l.startsWith('fd') || l.startsWith('fe80')) return true;
    const v4 = /::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(l);
    return v4 ? isPrivateAddress(v4[1]!) : false;
  }
  const [a, b] = ip.split('.').map(Number) as [number, number];
  return (
    a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224
  );
}

const CimdDocument = z.object({
  client_id: z.string(),
  client_name: z.string().max(200).optional(),
  redirect_uris: z.array(z.string().max(2000)).min(1).max(20),
  token_endpoint_auth_method: z.string().optional(),
  // Not part of RFC 7591: ChatGPT lists the methods it can use here, e.g. ["none", "private_key_jwt"].
  token_endpoint_auth_methods_supported: z.array(z.string()).max(20).optional(),
});

export type MetadataFetcher = (url: string) => Promise<unknown>;

/** Fetch a Client ID Metadata Document with SSRF protections: https only, public IPs only, no redirects, small and fast. */
export const fetchClientMetadata: MetadataFetcher = async (url) => {
  const host = new URL(url).hostname;
  const addrs = await lookup(host, { all: true });
  if (!addrs.length || addrs.some((a) => isPrivateAddress(a.address))) throw new ClientError('invalid_client', 'client_id host is not a public address');
  const res = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(5000), headers: { accept: 'application/json' } });
  if (!res.ok) throw new ClientError('invalid_client', `client metadata document returned HTTP ${res.status}`);
  const text = await res.text();
  if (text.length > 10_000) throw new ClientError('invalid_client', 'client metadata document too large');
  return JSON.parse(text);
};

export class ClientRegistry {
  constructor(
    private readonly db: Db,
    private readonly fetchMetadata: MetadataFetcher = fetchClientMetadata,
    private readonly cimdMaxAgeMs = 24 * 3600_000,
  ) {}

  /** Resolve a client_id: a registered DCR client, or a CIMD URL (fetched and cached). */
  async resolve(clientId: string): Promise<OAuthClient> {
    if (clientId.length > 2000) throw new ClientError('invalid_client', 'client_id too long');
    const [row] = await this.db.query<{ client_id: string; kind: 'dcr' | 'cimd'; client_name: string | null; redirect_uris: string[]; fetched_at: Date | null }>(
      `select client_id, kind, client_name, redirect_uris, fetched_at from planner.oauth_clients where client_id = $1`,
      [clientId],
    );
    const fresh = row && (row.kind === 'dcr' || (row.fetched_at && Date.now() - new Date(row.fetched_at).getTime() < this.cimdMaxAgeMs));
    if (row && fresh) return { clientId: row.client_id, kind: row.kind, clientName: row.client_name, redirectUris: row.redirect_uris };
    if (!isCimdClientId(clientId)) throw new ClientError('invalid_client', 'Unknown client_id');

    let doc: z.infer<typeof CimdDocument>;
    try {
      doc = CimdDocument.parse(await this.fetchMetadata(clientId));
    } catch (e) {
      throw e instanceof ClientError ? e : new ClientError('invalid_client', 'Invalid client metadata document');
    }
    if (doc.client_id !== clientId) throw new ClientError('invalid_client', 'client metadata document client_id mismatch');
    // This server only has public clients (PKCE, no client authentication). A client whose preferred
    // method is something else is fine if it says it can also work as a public client: ChatGPT's
    // document prefers private_key_jwt but lists "none" too.
    const preferred = doc.token_endpoint_auth_method ?? 'none';
    if (preferred !== 'none' && !doc.token_endpoint_auth_methods_supported?.includes('none'))
      throw new ClientError('invalid_client', 'Only public clients (token_endpoint_auth_method "none") are supported');
    const redirectUris = doc.redirect_uris.filter(validRedirectUri);
    if (!redirectUris.length) throw new ClientError('invalid_client', 'No valid redirect_uris');
    await this.db.query(
      `insert into planner.oauth_clients (client_id, kind, client_name, redirect_uris, metadata, fetched_at)
       values ($1, 'cimd', $2, $3, $4, now())
       on conflict (client_id) do update set client_name = excluded.client_name, redirect_uris = excluded.redirect_uris,
         metadata = excluded.metadata, fetched_at = now()`,
      [clientId, doc.client_name ?? null, redirectUris, JSON.stringify(doc)],
    );
    return { clientId, kind: 'cimd', clientName: doc.client_name ?? null, redirectUris };
  }

  /** RFC 7591 Dynamic Client Registration, public clients only. */
  async register(body: unknown): Promise<Record<string, unknown>> {
    const parsed = z
      .object({
        redirect_uris: z.array(z.string().max(2000)).min(1).max(10),
        client_name: z.string().max(200).optional(),
        token_endpoint_auth_method: z.string().optional(),
        grant_types: z.array(z.string()).optional(),
        response_types: z.array(z.string()).optional(),
        scope: z.string().max(200).optional(),
      })
      .safeParse(body);
    if (!parsed.success) throw new ClientError('invalid_client_metadata', 'redirect_uris is required');
    const m = parsed.data;
    if (!m.redirect_uris.every(validRedirectUri)) throw new ClientError('invalid_redirect_uri', 'redirect_uris must be https (or http on localhost) without fragments');
    if (m.grant_types && m.grant_types.some((g) => !['authorization_code', 'refresh_token'].includes(g)))
      throw new ClientError('invalid_client_metadata', 'Only authorization_code and refresh_token grants are supported');
    const clientId = `dcr_${randomToken(18)}`;
    const issuedAt = Math.floor(Date.now() / 1000);
    await this.db.query(
      `insert into planner.oauth_clients (client_id, kind, client_name, redirect_uris, metadata) values ($1, 'dcr', $2, $3, $4)`,
      [clientId, m.client_name ?? null, m.redirect_uris, JSON.stringify(m)],
    );
    // This server only issues public clients; a requested secret-based method is overridden (RFC 7591 section 3.2.1).
    return {
      client_id: clientId,
      client_id_issued_at: issuedAt,
      client_name: m.client_name,
      redirect_uris: m.redirect_uris,
      token_endpoint_auth_method: 'none',
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
    };
  }
}

/** Name shown on the consent screen: the CIMD URL's host (self-asserted names are not trusted), or the DCR name plus redirect host. */
export function clientLabel(c: OAuthClient, redirectUri: string): string {
  const redirectHost = new URL(redirectUri).host;
  if (c.kind === 'cimd') return new URL(c.clientId).host;
  return c.clientName ? `${c.clientName} (${redirectHost})` : redirectHost;
}
