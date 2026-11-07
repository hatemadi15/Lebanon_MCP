import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

/** URL-safe random token with `bytes` of entropy. */
export const randomToken = (bytes = 32) => randomBytes(bytes).toString('base64url');

/** SHA-256 of a high-entropy token (for storage and lookup). */
export const sha256 = (s: string) => createHash('sha256').update(s).digest();

/** Keyed hash for low-entropy values (e-mails, IPs, one-time codes) so stored hashes cannot be brute-forced offline. */
export const hmac = (secret: string, s: string) => createHmac('sha256', secret).update(s).digest();

export const safeEqual = (a: Buffer, b: Buffer) => a.length === b.length && timingSafeEqual(a, b);

/** PKCE S256: BASE64URL(SHA256(verifier)) */
export const pkceChallenge = (verifier: string) => createHash('sha256').update(verifier).digest('base64url');

/** 6-digit one-time code. */
export const randomOtp = () => String(randomBytes(4).readUInt32BE(0) % 1_000_000).padStart(6, '0');

/** AES-256-GCM for third-party tokens that must be recoverable (e.g. a future Resis token). Key: 32 bytes base64. */
export function encrypt(keyB64: string, plaintext: string): string {
  const key = Buffer.from(keyB64, 'base64');
  if (key.length !== 32) throw new Error('TOKEN_ENCRYPTION_KEY must be 32 bytes (base64)');
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', key, iv);
  const ct = Buffer.concat([c.update(plaintext, 'utf8'), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), ct]).toString('base64');
}

export function decrypt(keyB64: string, blob: string): string {
  const key = Buffer.from(keyB64, 'base64');
  const raw = Buffer.from(blob, 'base64');
  const d = createDecipheriv('aes-256-gcm', key, raw.subarray(0, 12));
  d.setAuthTag(raw.subarray(12, 28));
  return Buffer.concat([d.update(raw.subarray(28)), d.final()]).toString('utf8');
}
