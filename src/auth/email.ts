import type { EmailMessage, EmailSender } from './types.js';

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
