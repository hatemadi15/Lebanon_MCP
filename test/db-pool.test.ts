import { createServer, type Server, type Socket } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { createPgDb } from '../src/data/db.js';

/**
 * A minimal stand-in for Postgres: completes the startup handshake, then either answers every
 * simple query with an empty result or, like a connection that died unnoticed, never answers.
 */
function fakePostgres(mode: { answer: boolean }): Promise<{ server: Server; port: number; connections: () => number }> {
  let connections = 0;
  const msg = (type: string, body: Buffer = Buffer.alloc(0)) => {
    const head = Buffer.alloc(5);
    head.write(type, 0, 'latin1');
    head.writeInt32BE(body.length + 4, 1);
    return Buffer.concat([head, body]);
  };
  const int32 = (n: number) => {
    const b = Buffer.alloc(4);
    b.writeInt32BE(n);
    return b;
  };
  const server = createServer((socket: Socket) => {
    connections++;
    let started = false;
    let buf = Buffer.alloc(0);
    socket.on('data', (chunk) => {
      buf = Buffer.concat([buf, chunk]);
      for (;;) {
        if (!started) {
          if (buf.length < 4) return;
          const len = buf.readInt32BE(0);
          if (buf.length < len) return;
          buf = buf.subarray(len);
          started = true;
          socket.write(Buffer.concat([msg('R', int32(0)), msg('Z', Buffer.from('I'))])); // AuthenticationOk, ReadyForQuery
          continue;
        }
        if (buf.length < 5) return;
        const type = String.fromCharCode(buf[0]!);
        const len = buf.readInt32BE(1);
        if (buf.length < len + 1) return;
        buf = buf.subarray(len + 1);
        if (type === 'X') return socket.end(); // Terminate
        if (type === 'Q' && mode.answer) socket.write(Buffer.concat([msg('C', Buffer.from('SELECT 0\0')), msg('Z', Buffer.from('I'))]));
      }
    });
    socket.on('error', () => undefined);
  });
  return new Promise((resolve) =>
    server.listen(0, '127.0.0.1', () => resolve({ server, port: (server.address() as { port: number }).port, connections: () => connections })),
  );
}

describe('database pool', () => {
  let close: (() => Promise<void>)[] = [];
  afterEach(async () => {
    for (const c of close) await c();
    close = [];
  });

  it('fails a query that gets no answer instead of waiting for the platform to kill the request', async () => {
    const pg = await fakePostgres({ answer: false });
    const db = await createPgDb(`postgres://u:p@127.0.0.1:${pg.port}/db`, 'disable', { queryTimeoutMs: 300 });
    close.push(async () => {
      await db.close?.().catch(() => undefined);
      pg.server.close();
    });
    const started = Date.now();
    await expect(db.query('select 1')).rejects.toThrow(/timeout/i);
    expect(Date.now() - started).toBeLessThan(3000);
  });

  it('starts a fresh pool after an idle spell, so paused-instance connections are not reused', async () => {
    const pg = await fakePostgres({ answer: true });
    const db = await createPgDb(`postgres://u:p@127.0.0.1:${pg.port}/db`, 'disable', { freshAfterIdleMs: 50 });
    close.push(async () => {
      await db.close?.().catch(() => undefined);
      pg.server.close();
    });
    await db.query('select 1');
    await db.query('select 1');
    expect(pg.connections()).toBe(1); // back to back: the same connection
    await new Promise((r) => setTimeout(r, 120));
    await db.query('select 1');
    expect(pg.connections()).toBe(2); // after the idle spell: a new one
  });
});
