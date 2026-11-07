import type { EmailMessage, EmailSender } from './types.js';

/** The bare address from a From header: "Name <a@b.c>" -> "a@b.c". */
export function senderAddressOf(from: string | undefined): string | undefined {
  if (!from?.trim()) return undefined;
  return /<([^<>\s]+@[^<>\s]+)>/.exec(from)?.[1] ?? from.trim();
}

/** Local development only (refused in production by config): prints the message to the terminal. */
export class DevConsoleEmailSender implements EmailSender {
  readonly configured = true;
  async send(msg: EmailMessage) {
    process.stderr.write(`\n[dev e-mail] to ${msg.to}: ${msg.subject}\n${msg.text}\n\n`);
  }
}

/** No provider configured yet: sign-in is unavailable. */
export class DisabledEmailSender implements EmailSender {
  readonly configured = false;
  async send(): Promise<void> {
    throw new Error('E-mail delivery is not configured');
  }
}

/** Test helper: keeps messages in memory. */
export class MemoryEmailSender implements EmailSender {
  readonly configured = true;
  readonly sent: EmailMessage[] = [];
  async send(msg: EmailMessage) {
    this.sent.push(msg);
  }
}

/**
 * Resend (resend.com) over its HTTP API; no SDK needed. Free plan: 3,000
 * emails/month, 100/day. The sender must be on a domain verified in Resend
 * (SPF/DKIM), otherwise university mail servers will reject or junk it.
 */
export class ResendEmailSender implements EmailSender {
  readonly configured = true;

  constructor(
    private readonly apiKey: string,
    private readonly from: string,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  async send(msg: EmailMessage): Promise<void> {
    const res = await this.fetchImpl('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        authorization: `Bearer ${this.apiKey}`,
        'content-type': 'application/json',
        // Resend rejects requests without a User-Agent.
        'user-agent': 'LebanonCoursePlanner/0.1',
      },
      body: JSON.stringify({ from: this.from, to: [msg.to], subject: msg.subject, text: msg.text }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) {
      // Never include the recipient, the message or the key in errors/logs.
      throw new Error(`Resend returned HTTP ${res.status}`);
    }
  }
}
