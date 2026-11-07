import { serve } from '@hono/node-server';
import { buildRuntime } from './runtime.js';

const { app, config } = await buildRuntime();
serve({ fetch: app.fetch, port: config.PORT, hostname: '127.0.0.1' }, (info) => {
  console.log(`MCP server on http://127.0.0.1:${info.port}/mcp (catalog: ${config.CATALOG_SOURCE})`);
});
