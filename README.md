# Lebanon Course Planner (MCP)

A remote [MCP](https://modelcontextprotocol.io) server that helps university students in Lebanon plan conflict-free timetables from Claude or ChatGPT. It starts with AUB and is built to add LAU and other universities. A student adds it as a custom connector and asks things like:

> Build me a conflict-free Fall schedule with EECE 230, MATH 201 and ECON 212, no classes before 9, no Fridays.

It is a **planning aid only**. It never registers anyone for courses, and every answer says so and shows where the data came from (`source`) and when it was fetched (`data_as_of`).

**Status:** Phase 1, running on a **fixture snapshot** of real AUB Fall 2026-27 data (EECE 230, MATH 201, ECON 212). Live ingestion is built but switched off; see [Data source and terms](#data-source-and-terms).

## Tools

| Tool | Auth | What it does |
|---|---|---|
| `list_terms` | none | Terms, which ones have data, `data_as_of` |
| `search_courses` | none | Search by code/title/instructor; filter by days, time window, instructor, attribute, open seats |
| `get_sections` | none | All sections of a course: CRNs, meetings (Asia/Beirut), instructors, seats, restrictions, required components |
| `check_conflicts` | none | Time overlaps, TBA meetings, unknown CRNs, missing recitation/lab |
| `generate_schedules` | none | Ranked conflict-free timetables with tradeoffs. Takes avoid days, earliest/latest, preferred/avoided instructors, max gap, max days, open seats, kept CRNs, and "pick N from this list" |
| `save_schedule` | sign-in | Save a CRN set by name |
| `get_saved_schedules` | sign-in | List saved schedules |
| `delete_my_data` | sign-in | Delete the account and everything stored for it |

Catalog tools are annotated `readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false`, which is what both the Claude and ChatGPT directories check.

## Architecture

```
Claude / ChatGPT ──HTTPS──▶ Vercel function (api/index.ts → Hono app)
                              ├─ /mcp ............ MCP Streamable HTTP (SDK v2, stateless)
                              │    ├─ Origin allowlist, per-IP + per-user rate limits
                              │    ├─ optional Bearer token → AuthInfo
                              │    └─ tools ──▶ CatalogRepository ──▶ fixture | Postgres (cached per instance)
                              │                └▶ scheduler (pure: conflicts + backtracking generator)
                              ├─ /.well-known/* .. RFC 9728 + RFC 8414 metadata
                              ├─ /authorize /token /register /revoke  (own OAuth 2.1 server)
                              └─ /auth/<provider>/*  pluggable sign-in (magic link; Resis stub)
Supabase Postgres (private "planner" schema, RLS) ◀── ingestion job (GitHub Actions, off by default)
```

| Path | Role |
|---|---|
| `src/domain` | Types, time parsing, catalog building and link-rule inference |
| `src/sources/banner` | Banner 8 HTML parsers (pure) and the polite HTTP client |
| `src/scheduler` | `findConflicts` and `generateSchedules`: pure, no I/O |
| `src/data` | Repositories (memory/Postgres), account store, DB adapters |
| `src/mcp` | Tool definitions and input validation |
| `src/auth` | Authorization server, client registry (CIMD + DCR), providers |
| `src/http` | Hono app, security middleware, HTML pages |
| `supabase/migrations` | Schema, roles and RLS policies |

**Key decisions**
- **MCP TypeScript SDK v2** (`@modelcontextprotocol/server`), not v1. v1 is a maintenance line capped at the 2025-11-25 spec. v2's stateless `createMcpHandler` serves the current 2026-07-28 revision and 2025-era clients, which is what Claude and ChatGPT still document.
- **Our own authorization server.** The SDK only ships resource-server helpers now, so we implement the AS. It supports PKCE S256 only, public clients, Client ID Metadata Documents (preferred by both Claude and ChatGPT) with Dynamic Client Registration as a fallback, RFC 8707 audience binding, and the RFC 9207 `iss` parameter. Tokens are opaque and stored only as SHA-256 hashes. Refresh tokens rotate, and reuse revokes the whole grant.
- **Mixed auth.** Catalog tools work anonymously. For signed-in tools, Claude only starts sign-in on an HTTP 401 sent before the MCP SDK runs, while ChatGPT expects a tool result carrying `_meta["mcp/www_authenticate"]`. `/mcp` sends the 401, except for clients whose User-Agent matches `CHATGPT_UA_PATTERN`. That pattern is a best guess and needs checking against live ChatGPT.
- **Magic link plus code.** The e-mail has both a link and a 6-digit code, and both only work in the browser that started sign-in (a secret cookie binds them). This stops "sign in with someone else's address" attacks. Opening the link shows a confirm button, because mail scanners such as Outlook Safe Links pre-fetch links. Domains come from an allowlist (`AUTH_EMAIL_DOMAINS`).
- **Ingestion runs outside Vercel.** A polite crawl of a full term, one request every 2 s, takes longer than a Vercel function may run.

## Setup

Requires Node 20+.

```bash
npm install
```

```bash
npm test
```

```bash
npm run typecheck
```

**Run locally on the fixture, catalog tools only, no database:**

```bash
npm run dev
```

The MCP endpoint is `http://localhost:3000/mcp`.

**Run locally with sign-in.** This uses in-process Postgres (PGlite) with the real migrations and prints magic-link e-mails to the terminal:

```bash
NODE_ENV=development HASH_SECRET=$(openssl rand -base64 48) EMAIL_TRANSPORT=dev-console DATABASE_URL=pglite: CATALOG_SOURCE=postgres npm run start
```

**Test with the MCP Inspector** (verified with `@modelcontextprotocol/inspector` 2.14.0):

```bash
npx @modelcontextprotocol/inspector --cli http://localhost:3000/mcp --transport http --method tools/list
```

```bash
npx @modelcontextprotocol/inspector --cli http://localhost:3000/mcp --transport http --method tools/call --tool-name generate_schedules --tool-arg term=202710 --tool-arg 'required_courses=["EECE 230","MATH 201","ECON 212"]' --tool-arg 'avoid_days=["Friday"]' --tool-arg earliest_start=09:00
```

Use `npx @modelcontextprotocol/inspector` without `--cli` for the browser UI, where you can also try the OAuth flow. `scripts/oauth-smoke.ts` runs the whole sign-in flow with the official MCP client SDK against a running local server; see the header of that file.

**Production** needs Supabase (see [`supabase/README.md`](supabase/README.md)) and Vercel. Copy `.env.example` and set the values as Vercel environment variables. Secrets live only in environment variables. Then add the connector: [`docs/connectors.md`](docs/connectors.md). Nothing has been deployed yet.

## Security and privacy

- **No passwords anywhere.** E-mail addresses are stored only as an HMAC (`HASH_SECRET`) plus the domain. Tokens, codes and magic links are stored only as hashes.
- **Row-level security.** User tables are protected per user (`planner.current_user_id()`, set per transaction). The app connects as a least-privilege `planner_app` role, and one narrow `SECURITY DEFINER` function handles find-or-create at sign-in. The schema is private, so Supabase's REST API does not expose it.
- **Input validation.** Every tool input is validated with zod (lengths, formats, enums). Request bodies are capped at 256 KB.
- **Rate limits.** There are per-IP limits (hashed bucket keys) and per-user limits on `/mcp`, plus separate limits on `/authorize`, `/token`, `/register`, magic-link sends (per address and per IP) and code attempts (5 per link).
- **Logs** carry path, status, JSON-RPC method, tool name and timing. They never contain IPs, e-mails, tokens, query strings or bodies.
- **`delete_my_data`** deletes the user row. Saved schedules, codes and tokens cascade, and the user's magic-link records are removed.
- **Headers.** Origin allowlist on `/mcp`; `frame-ancestors 'none'`, `no-referrer` and `no-store` on auth pages.

## Data source and terms

AUB publishes its class schedule through a public, login-free Ellucian Banner 8 page (`www-banner.aub.edu.lb/pls/weba/bwckschd.p_disp_dyn_sched`). Phase 0 research found:

- **robots.txt** on that host is `User-agent: * / Disallow: /`, which forbids automated access.
- **AUB's [copyright terms](https://www.aub.edu.lb/Pages/CopyRight.aspx)** allow non-commercial copies that carry an AUB notice. Republishing needs written permission (contact: feedback@aub.edu.lb).

So:
- **Fixture.** The bundled fixture is a few pages saved by hand (about 8 requests), redacted, with notes in [`fixtures/README.md`](fixtures/README.md).
- **Ingestion is off** (`BANNER_INGEST_ENABLED=false`, plus a repository variable gate on the workflow). Even when enabled, the client reads robots.txt and refuses disallowed paths unless `BANNER_ROBOTS_OVERRIDE` records the university's written permission.
- **Politeness.** It identifies itself (`BANNER_USER_AGENT`), makes one request at a time with a 2 s minimum gap, backs off exponentially and caches every response. Seat counts need one request per section, so `--seats` is opt-in.
- **Options.** Get AUB's permission or an official export, or use Resis as the data source if its author agrees (see below).

**What the data shows** (Fall 2026-27):
- Labs are sometimes a second meeting inside the same CRN (EECE 230).
- Recitations are often separate 0-credit CRNs (MATH 201, ECON 212).
- AUB does not publish which recitations go with which lecture. The generator always picks one of each and tells students to confirm the pairing.

**LAU** runs the same Banner 8 page at `banweb.lau.edu.lb/prod/`, so the parser should work unchanged. Its website terms have not been reviewed yet.

## How Resis integration would plug in

[Resis](https://resis.org) has no API or OAuth today. Its author has offered to discuss API access. Until an official method is agreed, nothing here talks to Resis: it is not scraped, and no Resis password is ever requested, stored or forwarded. There are two extension points.

1. **Data source.** A Resis adapter would produce the same `CatalogSnapshot` the Banner ingester produces and load it with `replaceTermSnapshot`. Tools, scheduler and schema stay as they are. If Resis knows the real lecture/recitation pairings, they go into `LinkRule.pairs` with `basis: 'resis'`, and the "confirm the pairing" notes go away.
2. **Sign-in and personal data.** `src/auth/providers/resis.ts` (`ResisAuthProvider`, disabled) documents the plan:
   - Resis runs OAuth 2.0 with PKCE, and our server is a client of it.
   - The student clicks "Continue with Resis" on our sign-in page and approves on resis.org.
   - We store Resis tokens encrypted at rest (`TOKEN_ENCRYPTION_KEY`, AES-256-GCM) under RLS.
   - New tools such as `get_resis_schedules` call Resis server-side, so the AI client never sees a Resis token.
   - `delete_my_data` also revokes the Resis grant.

   If Resis prefers to host the MCP endpoint itself, the scheduler and tools can move as a library.
