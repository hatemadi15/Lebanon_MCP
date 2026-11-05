// Vercel Function entry: every path is rewritten here (see vercel.json).
import { handle } from 'hono/vercel';
import { buildRuntime } from '../src/runtime.js';

const { app } = await buildRuntime();
const h = handle(app);

export const GET = h;
export const POST = h;
export const DELETE = h;
export const OPTIONS = h;
