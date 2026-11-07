// Vercel entry point (Hono zero-config): the default export is the app.
// Local development uses src/dev-server.ts instead.
import { Hono } from 'hono';
import { buildRuntime } from './runtime.js';

const { app } = await buildRuntime();

const root = new Hono();
root.route('/', app);

export default root;
