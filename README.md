# Lebanon Course Planner (MCP)

A remote [MCP](https://modelcontextprotocol.io) server that helps AUB and LAU students plan conflict-free timetables from Claude or ChatGPT. A student adds it as a custom connector and asks things like:

> Build me a conflict-free Fall schedule with EECE 230, MATH 201 and ECON 212, no classes before 9, no Fridays.

It is a **planning aid only**. It never registers anyone for courses, and every answer says so and shows where the data came from (`source`) and when it was fetched (`data_as_of`).

**Status (2026-11-07):** live at **`https://lebanon-course-planner.vercel.app/mcp`** (Vercel, Frankfurt), serving the full catalog from Supabase, synced daily from the Resis API:

| University | Terms | Sections |
|---|---|---|
| AUB | Spring 2026-27, Fall 2026-27 | 3,244 and 3,534 |
| LAU | Fall 2026, Summer 2026 | 2,576 and 405 |

Sign-in for saved schedules is live: a magic link or code is e-mailed from `signin@planner.purpigal.com`. The bundled fixtures are used by tests, previews and local development.

**Credits.**
- **Class timetables** (sections, times, seats, lecture–recitation pairings) come from [Resis](https://resis.org), built by René Adaimi, who shares its data with this planner through a read-only API.
- **Program requirements and course descriptions** come from AUB's undergraduate catalogue and department websites, used with AUB's permission.

## Tools

| Tool | Auth | What it does |
|---|---|---|
| `list_terms` | none | Terms, which ones have data, `data_as_of` |
| `search_courses` | none | Search by code/title/instructor; filter by days, time window, instructor, attribute (GE category), campus, open seats, a course list, or `counts_for` a program (e.g. technical electives for CCE) |
| `get_sections` | none | All sections of a course: CRNs, meetings (Asia/Beirut), instructors, seats, restrictions, and which recitations/labs go with which lecture (`goes_with`) |
| `check_conflicts` | none | Time overlaps, TBA meetings, unknown CRNs, missing or wrongly paired recitation/lab |
| `generate_schedules` | none | Ranked conflict-free timetables with tradeoffs. Takes avoid days, earliest/latest, preferred/avoided instructors, max gap, max days, campuses, open seats, kept CRNs, and "pick N from this list" |
| `find_programs` | none | Majors, minors, tracks, concentrations and focus areas by name or abbreviation ("CCE", "ChE", "minor in data science", "EECE"); AUB, and LAU once loaded |
| `get_program_requirements` | none | A program's requirements, elective lists, tracks/concentrations, minors and GE text from the current catalogue, with the course codes they name |
| `get_course_info` | none | Catalogue description, credits and prerequisites; which programs list the course; where it is offered and its GE categories |
| `search_catalogue` | none | Full-text search of program sections and course descriptions |
| `list_course_attributes` | none | GE categories (and other attributes) used in a term, for `search_courses(attribute=...)` |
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
                              ├─ /public/mcp ..... the same tools without sign-in or saved schedules
                              │                    (ChatGPT's plugin directory; see docs/chatgpt-plugin.md)
                              ├─ /.well-known/* .. RFC 9728 + RFC 8414 metadata, OpenAI domain check
                              ├─ /authorize /token /register /revoke  (own OAuth 2.1 server)
                              └─ /auth/<provider>/*  pluggable sign-in (magic link; Resis stub)
Supabase Postgres (private "planner" schema, RLS) ◀── /internal/cron (Vercel Cron, daily):
                                                       Resis read-only API | Banner (kept off)
```

| Path | Role |
|---|---|
| `src/domain` | Types, time parsing, catalog building and link-rule inference |
| `src/sources/resis` | Resis API parser (pure) and client (key in header, paced) |
| `src/sources/banner` | Banner 8 HTML parsers (pure) and the polite HTTP client |
| `src/ingest` | Per-term sync into Postgres (Resis: only when a semester's `lastUpdate` changes) |
| `src/scheduler` | `findConflicts` and `generateSchedules`: pure, no I/O |
| `src/catalogue` | Catalogues: course-code extraction, page/PDF/LAU parsers (pure), the bundled datasets and lookups |
| `scripts/catalogue` | Polite catalogue crawlers (AUB, LAU) and the dataset builds |
| `src/data` | Repositories (memory/Postgres), account store, DB adapters |
| `src/mcp` | Tool definitions and input validation |
| `src/auth` | Authorization server, client registry (CIMD + DCR), providers |
| `src/http` | Hono app, security middleware, HTML pages (`pages.ts`) and their stylesheets (`styles.ts`) |
| `supabase/migrations` | Schema, roles and RLS policies |

**Key decisions**
- **MCP TypeScript SDK v2** (`@modelcontextprotocol/server`), not v1. v1 is a maintenance line capped at the 2025-11-25 spec. v2's stateless `createMcpHandler` serves the current 2026-07-28 revision and 2025-era clients, which is what Claude and ChatGPT still document.
- **Our own authorization server.** The SDK only ships resource-server helpers now, so we implement the AS. It supports PKCE S256 only, public clients, Client ID Metadata Documents (preferred by both Claude and ChatGPT) with Dynamic Client Registration as a fallback, RFC 8707 audience binding, and the RFC 9207 `iss` parameter. Tokens are opaque and stored only as SHA-256 hashes. Refresh tokens rotate, and reuse revokes the whole grant.
- **Mixed auth.** Catalog tools work anonymously. For signed-in tools, Claude only starts sign-in on an HTTP 401 sent before the MCP SDK runs, while ChatGPT expects a tool result carrying `_meta["mcp/www_authenticate"]`. `/mcp` sends the 401, except for clients whose User-Agent matches `CHATGPT_UA_PATTERN`. That pattern is a best guess and needs checking against live ChatGPT.
- **A no-sign-in edition for ChatGPT's directory.** `/public/mcp` serves every planning tool but none that needs an account (`buildServer({ publicOnly: true })`), so ChatGPT's plugin directory can list it as "No authentication" and reviewers need no test login. Its package is in `chatgpt-plugin/`, and `docs/chatgpt-plugin.md` has the submission steps. Claude's Connectors Directory lists the full connector at `/mcp` instead, which asks for sign-in only when a student uses saved schedules; `docs/claude-directory.md` has those steps. A demo video of live answers is at `public/demo/lebanon-course-planner-demo.mp4` (re-record with `node scripts/demo/record-demo.cjs`).
- **Magic link plus code.** The e-mail has both a link and a 6-digit code, and both only work in the browser that started sign-in (a secret cookie binds them). This stops "sign in with someone else's address" attacks. Opening the link shows a confirm button, because mail scanners such as Outlook Safe Links pre-fetch links. Domains come from an allowlist (`AUTH_EMAIL_DOMAINS`).
- **Pages with no external assets.** The website and the sign-in pages are server-rendered strings with inline CSS, under a Content Security Policy that allows nothing external. The only script is `/forms.js`, and the pages work without it.
  - **Look:** a student's desk during registration. The timetable is a green-bar printout marked up with highlighters, with taped scraps, a cutting mat, sticky notes and an index card around it.
  - **Assets:** fonts (Young Serif, IBM Plex Sans and Mono, Caveat; all OFL) and a few SVG textures, served from `public/`.
  - **Typography:** `smart()` sets apostrophes and quotation marks typographically in text, and leaves tags and code alone.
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

**Production** needs Supabase (see [`supabase/README.md`](supabase/README.md)) and Vercel. Copy `.env.example` and set the values as Vercel environment variables. Secrets live only in environment variables. Then add the connector: [`docs/connectors.md`](docs/connectors.md).

## Deployment

| Piece | Where | State |
|---|---|---|
| App | Vercel project `lebanon-course-planner` (Hobby), Hono zero-config entry `src/index.ts`, functions in `fra1` (Frankfurt, next to the database) | Live; pushes to `main` deploy production |
| Database | Supabase project `lebanon-course-planner` (free, `eu-central-1`), migrations `0001`–`0003` | Live; app connects as `planner_app` via the `aws-1-eu-central-1` transaction pooler with TLS verify-full |
| Data sync | `/internal/cron`, Vercel Cron once a day, scheduled for 01:17 UTC; on Hobby it fires sometime in that hour (about 3–5 am Beirut time) | Live; first run loaded 9,759 sections in 66 s with 6 Resis requests |
| Sign-in | Magic link via Resend from `signin@planner.purpigal.com` | Live (`EMAIL_TRANSPORT=resend`; the key is stored as `RESIS_MCP_RESEND`, an accepted alias) |

**Production environment variables:**
- **Plain:** `PUBLIC_BASE_URL`, `CATALOG_SOURCE=postgres` (previews: `fixture`), `EMAIL_TRANSPORT=resend` (previews: `disabled`), `EMAIL_FROM`, `RESIS_INGEST_ENABLED=true`.
- **Sensitive, write-only in Vercel:** `DATABASE_URL`, `INGEST_DATABASE_URL`, `HASH_SECRET` (a separate one for previews), `CRON_SECRET`, `RESIS_API_KEY`, `RESIS_MCP_RESEND` (Resend key).

To rotate a database password, set a new one for the role in Supabase and update the matching variable in Vercel. `/healthz` reports `"db":"ok"` when the connection works.

**Deployment Protection** is "standard": previews and per-deployment URLs need a Vercel login, but the production domain is public, which Claude and ChatGPT need.

**Function region.** For Hono zero-config projects on Fluid compute, Vercel takes the region from the **project** setting (Settings → Functions → Region, API `resourceConfig.functionDefaultRegions`). The `regions` key in `vercel.json` alone left functions in the default `iad1` (Washington), so every database query crossed the Atlantic. The project is set to `fra1`. The `x-vercel-id` response header shows the serving region as `<edge>::fra1::<id>`.

### Operations

**What runs on its own:**
- **Daily job** (`/internal/cron`):
  - Lists the semesters for AUB and LAU (2 Resis requests).
  - Re-downloads any of the two newest semesters per university whose Resis `lastUpdate` changed (at most 4 more requests). New semesters are picked up automatically.
  - Keeps up to six older semesters per university for history questions (`RESIS_PAST_TERMS_PER_UNI`). A finished semester is downloaded once and then skipped. A first backfill stops starting downloads after 150 s (`RESIS_INGEST_BUDGET_SECONDS`) and carries on the next night.
  - Removes expired sign-in state.
- **Production deploys** on every push to `main`.

**How much it's used.** `planner.tool_usage` counts tool calls: one row per day (Beirut time), edition (`full` for `/mcp`, `public` for `/public/mcp`) and tool.
- It holds counts only. There is no user, IP address, token or question, and the privacy page says so.
- Only names of real tools are counted, and only requests that went through. A counting error is logged and never affects the reply.
- Totals per tool: `select tool, sum(calls) from planner.tool_usage group by tool order by 2 desc;`
- Calls per week: `select date_trunc('week', day)::date as week, sum(calls) from planner.tool_usage group by 1 order by 1;`
- Vercel's request history isn't a substitute. Its API refuses observability queries for this account, and its runtime logs keep only an hour on the Hobby plan.

**Nothing needs regular attention.** Watch for:
- **Vercel's free memory allowance** (360 GB-hours of Fluid Provisioned Memory a month, shared by every project on the team). Going over it pauses the whole team.
  - This happened on 2026-11-19. AI apps held `subscriptions/listen` streams open, and each one kept a function running until the 300 s limit. With the daily job stopped too, Supabase paused the database a week later.
  - The server now advertises `tools.listChanged: false`, so those streams end at once. Repeated "Task timed out after 300 seconds" errors on `/mcp` would mean the problem is back.
- **Supabase pausing.** Free projects pause after a week of too little database activity, and Supabase emails a warning first. The daily job and normal use should keep the project active. If it does pause, click **Resume project** in the Supabase dashboard.
- **A failed sync.** The previous data stays in place, and the next day's run tries again. Search the Vercel runtime logs for `internal/cron` to see the per-term results.

**Run the sync now:** Vercel → project → Settings → Cron Jobs → **Run**, or `vercel crons run /internal/cron`.

**Force a re-download when Resis changed data without changing `lastUpdate`:** move the stored timestamp back by a second, then run the sync:

```sql
update planner.terms set fetched_at = fetched_at - interval '1 second'
where institution = 'AUB' and code = '202720';
```

## Security and privacy

- **No passwords anywhere.** E-mail addresses are stored only as an HMAC (`HASH_SECRET`) plus the domain. Tokens, codes and magic links are stored only as hashes.
- **Row-level security.** User tables are protected per user (`planner.current_user_id()`, set per transaction). The app connects as a least-privilege `planner_app` role, and one narrow `SECURITY DEFINER` function handles find-or-create at sign-in. The schema is private, so Supabase's REST API does not expose it.
- **Input validation.** Every tool input is validated with zod (lengths, formats, enums). Request bodies are capped at 256 KB.
- **Rate limits.** There are per-IP limits (hashed bucket keys) and per-user limits on `/mcp`, plus separate limits on `/authorize`, `/token`, `/register`, magic-link sends (per address and per IP) and code attempts (5 per link).
  - Per-IP limits are generous on purpose (e.g. 1,200 tool calls a minute, 150 sign-in e-mails per 15 minutes). Tool, token and registration requests come from Claude's and ChatGPT's servers on behalf of many students, and students on campus Wi-Fi share a few public addresses.
  - The limits per user, per e-mail address (3 sign-in e-mails per 15 minutes) and per sign-in attempt protect individuals.
- **Logs** carry path, status, JSON-RPC method, tool name and timing. They never contain IPs, e-mails, tokens, query strings or bodies.
- **`delete_my_data`** deletes the user row. Saved schedules, codes and tokens cascade, and the user's magic-link records are removed.
- **Headers.** Origin allowlist on `/mcp`; `frame-ancestors 'none'`, `no-referrer` and `no-store` on auth pages.

## Data source and terms

AUB and LAU both publish their class schedules through public, login-free Ellucian Banner 8 pages (`www-banner.aub.edu.lb/pls/weba/…`, `banweb.lau.edu.lb/prod/…`).

**Source: the Resis read-only API.** René Adaimi (Resis) offered a read-only API with a key, covering AUB (`uni=1`) and LAU (`uni=2`). Resis scrapes the same Banner pages; he confirmed he has no agreement with either university. Using his feed means one scraper instead of two, and it adds LAU and the lecture–recitation links. It does not add university permission.

What we follow:
- **Rate limit:** about 5 requests per minute; the client paces at 13 s.
- **Caching:** a semester is downloaded only when its `lastUpdate` changes. The key goes only in the `Authorization` header.
- **Attribution:** every timetable answer names Resis (resis.org) as its source, and the server asks the assistant to credit Resis when it presents sections or schedules. The website credits Resis and René Adaimi on the landing page, on the privacy page and in every page footer.

What the data means for answers:
- **Freshness:** Resis refreshes about 100 sections per hour. `data_as_of` is the semester's `lastUpdate`, which is the *newest* data, so each Resis answer carries a note that sections, and seats especially, can be hours out of date. Per-section timestamps are a requested addition.
- **Pairings:** Resis's `connected` field gives real lecture ↔ recitation/lab pairs. They are wrong to guess: MATH 201 L1 only goes with E1–E3. These are stored as explicit pairs, read in both directions, with links to missing CRNs dropped.
- **LAU:** the samples have no `connected` field, so LAU labs are paired with any lecture *on the same campus*, plus a "confirm the pairing" note. LAU courses are split across Beirut and Byblos, so schedules can be limited by campus and are penalised for mixing them.
- **Seats:** `seats.reserved` behaves like Banner's enrolled ("Actual") count in the LAU sample. In the AUB Spring sample it is 0 everywhere, probably because registration hasn't opened. This reading is unconfirmed.
- **Timestamps:** `lastUpdate` is read as UTC. In the samples it sits exactly two hours behind the Beirut-local `time` field. Unconfirmed.
- **Current and past terms:** each university's two newest terms with data are *current*: schedules, clash checks and saved schedules use only these.
  - Older loaded terms are *past*. They are kept for history: when a course was last offered, and who taught it (`get_course_info` returns `offered_before`).
  - A planning tool given a past term refuses and names the current ones. Any other answer about a past term says it is past.

**Our own Banner scraper stays off.** It is built and tested, but AUB's Banner host has `robots.txt` set to `User-agent: * / Disallow: /`. AUB's [copyright terms](https://www.aub.edu.lb/Pages/CopyRight.aspx) allow non-commercial copies that carry an AUB notice, and republishing needs written permission (contact: feedback@aub.edu.lb). Ingestion is gated twice: `BANNER_INGEST_ENABLED=false`, plus a workflow variable. Even when enabled, the client refuses robots.txt-disallowed paths unless `BANNER_ROBOTS_OVERRIDE` records the university's written permission.

**Still open:** written permission from AUB (and LAU) would make the whole chain official, whichever scraper is used.

## Catalogues (programs, electives, course descriptions)

Students also ask what counts for their major: technical electives, tracks and concentrations, minors, General Education, prerequisites. Those answers come from the universities' undergraduate catalogues, bundled as `fixtures/catalogue/aub.json` and `fixtures/catalogue/lau.json`:

| AUB 2026–27 | |
|---|---|
| Program pages (all six faculties) | 42 |
| Sections: requirements, electives, tracks/concentrations/focus areas, minors, GE | 377 |
| …of which lists from department websites | 24 |
| Course descriptions with credits and prerequisites | 1,967 |

**AUB**
- **Where it comes from.**
  - Program pages: the catalogue on `www.aub.edu.lb/Registrar/catalogue<year>/ug/`.
  - Course descriptions: the six faculty catalogue PDFs. The web pages load descriptions through a `/_layouts/` service that robots.txt disallows, so the published PDFs are used instead.
  - Department websites: lists that departments publish beside the catalogue, such as approved science and technical electives, minors and focus areas. `crawl-aub-depts.ts` reads department and program pages, the lists those pages load in the browser, and their document libraries. `build-aub.ts` files each list under the catalogue program it belongs to, labelled "(department website)" with its URL, and only where the catalogue does not already list the same courses. For example, Chemical Engineering's approved science electives are a PDF that is linked only from a QR code on the department's curriculum chart.
- **Programs the newest catalogue lacks.** AUB's 2026-27 catalogue has no page for the Computer Science and Engineering (CSE) major, though its other pages still refer to "the CSE Program".
  - The CSE parts of the 2025-26 Electrical and Computer Engineering page are kept: requirements, focus areas, and math, science and pre-approved electives. That year's CCE and ECE parts are not, since 2026-27 has them.
  - Every answer from that page carries `catalogue_year: "2025-26"` and a note that details may have changed.
  - `scripts/catalogue/earlier-pages.ts` lists such pages. The crawler skips one once the newest catalogue has a page of the same name.
- **What is left out on purpose.** Study plans (term-by-term curricula), academic rules (load, probation, residency), staff lists, mission statements and graduate programs.
- **How answers use it.** Tools return the catalogue's own wording with the course codes it names.
  - Shorthand is expanded: "CHEN 314, 490", "MATH 218/219", "MATH/STAT 234" and "SOAN 240–242" each name several courses.
  - Exclusions ("except CMPS 260") and levels are kept: "EECE 4xx", "EECE 300 or 400 level courses", and "CMPS elective numbered 214 or above" (stored as `CMPS 214+`). Placements such as "placed in ENGL 203 or above" are not read as course lists.
  - Elective lists printed inside requirements ("Technical Electives: …") become elective lists of their own. A line pointing to "the list of CCE Focus Area courses" gets that list's courses. An exclusion applies only within its own list.
  - `get_sections` also says which catalogue programs and lists a course counts toward. A search containing program words ("technical elective") points the assistant to `counts_for`.
  - Every answer names the catalogue year and tells students to confirm with their advisor, since they follow the catalogue of the year they entered.
  - The 2026–27 catalogue does not use "non-technical electives"; programs list General Education categories instead, and the tools say so.
- **Notes we add.** Where the catalogue refers to a list that neither it nor the department publishes, `build-aub.ts` can add a note marked `editorial`; tools label it as not catalogue wording. There are none today: the Chemical Engineering science-electives note was replaced by the department's own approved list.
- **Known gaps.**
  - Graduate courses named in elective lists (e.g. EECE 6xx, CMPS 3xx) have no description; they are in the graduate catalogue.
  - Architecture electives are described by number pattern ("ARCH 01"), not as a list.
- **Permission.** AUB gave permission by email, to the project owner in November 2026, to collect its catalogue and department websites. That covers the content department pages load from their SharePoint lists and document libraries. Every answer still carries AUB's copyright notice ([terms](https://www.aub.edu.lb/Pages/CopyRight.aspx)).

**LAU.** The current catalogue (2026–2027) is on `catalog.lau.edu.lb/<year>/`. Program pages are under `/undergraduate/programs/`, and there is one course-description page per subject under `/courses/`. Its robots.txt allows crawling, but LAU's Cloudflare firewall refuses this project's cloud server (HTTP 403 on every page, whatever the User-Agent), so `fixtures/catalogue/lau.json` is still empty and the tools say LAU's catalogue is not loaded yet.
- `scripts/catalogue/crawl-lau.ts` and `build-lau.ts` are ready. The parsers are tested on pages shaped like LAU's.
- The scheduled refresh tries LAU from GitHub's servers, which are refused too.
- **To do:** run the LAU crawl once from a home connection. The steps are in [docs/lau-catalogue.md](docs/lau-catalogue.md).
- Another option is to ask LAU to allow the crawler, at provost.office@lau.edu.lb, which is also where to ask about reuse.

**Collection rules (both).** The crawlers send an identifying User-Agent and make one request at a time with a 2.5 s pause. They store page content under `.cache/`, which is not committed. A firewall refusal stops the crawl with a message rather than being worked around.
- The catalogue crawlers follow robots.txt.
- The AUB department-site crawler also reads, read-only, the lists and libraries that department pages load in the browser. Those reads go through SharePoint's REST API, whose query-string URLs robots.txt asks crawlers to avoid; AUB's permission covers them. It reads public pages only, nothing behind a login, and skips news, events, research centres and graduate programs.

**Keeping it current.** `.github/workflows/catalogue.yml` runs monthly (and on demand from the Actions tab).
- It picks the newest published catalogue year by itself. A new year appears over the summer, so from July the next year is tried first.
- It re-crawls both universities and the AUB department websites, rebuilds, and runs the tests. A full run takes about an hour.
- It opens or updates a "Refresh course catalogue data" pull request only when content changed, with a summary of what changed and any warnings. Warnings include failing tests and notes written for an older catalogue year.
- Review the summary and the `*.report.md` diff before merging, since a changed page can parse differently.
- It needs Settings › Actions › General › Workflow permissions › "Allow GitHub Actions to create and approve pull requests" (enabled).

By hand:

```bash
NODE_USE_ENV_PROXY=1 npx tsx scripts/catalogue/crawl-aub.ts --year auto   # NODE_USE_ENV_PROXY only behind an HTTPS proxy
NODE_USE_ENV_PROXY=1 npx tsx scripts/catalogue/crawl-aub-depts.ts        # department websites; --faculty msfea for one faculty
npx tsx scripts/catalogue/build-aub.ts --year auto                       # needs pdftotext (poppler)
```

```bash
npx tsx scripts/catalogue/crawl-lau.ts --year auto
```

```bash
npx tsx scripts/catalogue/build-lau.ts --year auto
```

## How Resis integration plugs in

1. **Data (implemented, waiting for a key).**
   - `src/sources/resis` turns Resis responses into the same `CatalogSnapshot` the Banner parser produces.
   - `src/ingest/resis.ts` syncs the newest two semesters per university, then up to six older ones kept for history. It runs daily from `/internal/cron` (Vercel Cron), downloads a semester only when its `lastUpdate` changed, and refuses to replace stored data with a much smaller response unless forced.
   - The API is `POST https://resis.org/api/` with `{"method": "listSemesters" | "getSemester", "uniId", "semesterId"}` and an `X-API-Key` header. Limits are 5 requests a minute and 500 a day.
     - A daily sync normally uses at most 6.
     - While older semesters are first loaded, it uses up to about 10, and fewer each night until they are all in.
   - `.github/workflows/ingest-resis.yml` is a manual backup that needs GitHub secrets.
   - Offline: `npm run ingest -- --source resis --from-dir <saved responses> --out snapshots.json`.
2. **Student accounts (not available).** Resis has no OAuth and none is planned for now, so students cannot link their Resis accounts. `src/auth/providers/resis.ts` stays a disabled stub and documents the plan:
   - OAuth 2.0 with PKCE, with our server as the client.
   - Tokens encrypted at rest (`TOKEN_ENCRYPTION_KEY`) under RLS.
   - Server-side tools such as `get_resis_schedules`.
   - `delete_my_data` revokes the Resis grant.

   Nothing in this repository asks for, stores or forwards a Resis password.

## License

The code is released under the [MIT License](LICENSE), © 2026 Hatem Madi.

The license does not cover third-party data in this repository. AUB's catalogue text and Banner pages, and the timetable data from Resis (everything under `fixtures/`), belong to their owners. See [`fixtures/README.md`](fixtures/README.md) and [Data source and terms](#data-source-and-terms). The fonts in `public/fonts/` are under the SIL Open Font License, included beside them.
