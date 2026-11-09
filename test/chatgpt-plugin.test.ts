import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config.js';
import { MemoryCatalog } from '../src/data/memory.js';
import { createApp } from '../src/http/app.js';
import { MemoryRateLimiter } from '../src/security/rate-limit.js';
import { loadFixture } from './helpers.js';

/**
 * The package for ChatGPT's plugin directory (chatgpt-plugin/). These checks mirror OpenAI's
 * submission limits, so a bad edit fails here rather than in the portal.
 */
const dir = join(import.meta.dirname, '..', 'chatgpt-plugin');
const plugin = JSON.parse(readFileSync(join(dir, 'plugin.json'), 'utf8'));
const mcp = JSON.parse(readFileSync(join(dir, 'mcp.json'), 'utf8'));
const openai = plugin.extensions['com.openai'];
const ui = openai.interface;

const { terms, snapshot } = loadFixture();
const app = createApp({
  config: loadConfig({ NODE_ENV: 'test', PUBLIC_BASE_URL: 'https://planner.test' } as NodeJS.ProcessEnv),
  catalog: MemoryCatalog.fromSnapshot(snapshot, terms),
  rateLimiter: new MemoryRateLimiter(),
});

describe('ChatGPT plugin package', () => {
  it('has a valid name and listing within the length limits', () => {
    expect(plugin.$schema).toBe('https://agent-plugins.org/schemas/1.0.0/plugin.schema.json');
    expect(plugin.name).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
    expect(plugin.name.length).toBeLessThanOrEqual(64);
    expect(plugin.version).toMatch(/^\d+\.\d+\.\d+$/);
    expect(ui.displayName.length).toBeLessThanOrEqual(30);
    expect(ui.shortDescription.length).toBeLessThanOrEqual(30);
    expect(ui.longDescription.length).toBeLessThanOrEqual(4000);
    expect(ui.developerName.length).toBeLessThanOrEqual(80);
    expect(ui.category).toBeTruthy();
    expect(ui.capabilities.length).toBeLessThanOrEqual(20);
    for (const c of ui.capabilities) expect(c.length).toBeLessThanOrEqual(120);
    expect(ui.defaultPrompt.length).toBeLessThanOrEqual(3);
    for (const p of ui.defaultPrompt) expect(p.length).toBeLessThanOrEqual(128);
    expect(ui.brandColor).toMatch(/^#[0-9A-Fa-f]{6}$/);
    expect(ui.displayName).not.toMatch(/\b(?:MCP|Plugin)\b/i);
  });

  it('links to website, support, privacy and terms pages that exist', async () => {
    for (const key of ['websiteURL', 'supportURL', 'privacyPolicyURL', 'termsOfServiceURL']) {
      const url = new URL(ui[key]);
      expect(url.protocol).toBe('https:');
      expect(ui[key].length).toBeLessThanOrEqual(1024);
      const res = await app.fetch(new Request(`https://planner.test${url.pathname}`));
      expect(res.status, `${key} ${url.pathname}`).toBe(200);
    }
  });

  it('ships a square PNG logo of at least 48 px', () => {
    expect(ui.logo).toMatch(/^\.\//);
    const png = readFileSync(join(dir, ui.logo));
    expect(png.subarray(1, 4).toString('latin1')).toBe('PNG');
    const width = png.readUInt32BE(16);
    const height = png.readUInt32BE(20);
    expect(width).toBe(height);
    expect(width).toBeGreaterThanOrEqual(48);
    expect(png.length).toBeLessThan(5 * 1024 * 1024);
  });

  it('connects one remote server, the no-sign-in edition, without auth or headers', () => {
    const servers = Object.values(mcp.mcpServers) as { type: string; url: string; headers?: unknown; extensions?: any }[];
    expect(servers).toHaveLength(1);
    const [server] = servers;
    expect(server!.type).toBe('streamable-http');
    expect(new URL(server!.url).protocol).toBe('https:');
    expect(new URL(server!.url).pathname).toBe('/public/mcp');
    expect(server!.extensions['com.openai'].auth.type).toBe('none');
    expect(server!.headers).toBeUndefined();
  });

  it('has exactly five positive and three negative review cases, naming real tools', async () => {
    const { positive, negative } = openai.review.test_cases;
    expect(positive).toHaveLength(5);
    expect(negative).toHaveLength(3);
    for (const c of [...positive, ...negative]) {
      expect(c.description).toBeTruthy();
      expect(c.prompt).toBeTruthy();
    }
    const client = new Client({ name: 'test', version: '1.0.0' });
    await client.connect(
      new StreamableHTTPClientTransport(new URL('https://planner.test/public/mcp'), { fetch: async (url, init) => app.fetch(new Request(url, init)) }),
    );
    const tools = new Set((await client.listTools()).tools.map((t) => t.name));
    for (const c of positive) {
      expect(c.expected_behavior).toBeTruthy();
      expect(c.tools_triggered.length).toBeGreaterThan(0);
      for (const t of c.tools_triggered) expect(tools, t).toContain(t);
    }
  });
});
