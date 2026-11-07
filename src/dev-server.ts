import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { Hono } from 'hono';
import { buildRuntime } from './runtime.js';

const { app, config } = await buildRuntime();
// On Vercel, files in public/ (fonts, icon, forms.js) are served by the CDN; mirror that locally.
const root = new Hono();
root.use('*', serveStatic({ root: './public' }));
root.route('/', app);
serve({ fetch: root.fetch, port: config.PORT, hostname: '127.0.0.1' }, (info) => {
  console.log(`MCP server on http://127.0.0.1:${info.port}/mcp (catalog: ${config.CATALOG_SOURCE})`);
});
