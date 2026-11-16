# Listing in ChatGPT's plugin directory

ChatGPT has no link that fills in a custom connector for you, the way Claude's install link does. The only one-click way to add it in ChatGPT is a listing in ChatGPT's plugin directory: students find **Lebanon Course Planner** there and click to add it. A listing also reaches students whose ChatGPT plan can't add custom MCP servers at all.

## What we submit

The directory version is **the no-sign-in edition** at `https://lebanon-course-planner.vercel.app/public/mcp`. It has every planning tool but no saved schedules:
- schedules, sections and clash checks;
- electives, programs and prerequisites.

The reasons for leaving sign-in out:

- OpenAI requires reviewers to log in with a password and no email codes or magic links. Our sign-in is an email code, so the signed-in tools can't be reviewed as they are.
- With no sign-in, the listing collects nothing about anyone, and reviewers need no test account.
- Students who want saved schedules can still add the full connector by hand (see the website).

To add saving to the listing later, we would need a reviewer login that works without email codes. That is a security decision for the owner, so it isn't built.

## What's in the repo

| Piece | Where |
|---|---|
| No-sign-in MCP endpoint | `/public/mcp`, built with `buildServer({ publicOnly: true })` |
| Package for upload | `chatgpt-plugin/`: `plugin.json` (listing, review cases), `mcp.json` (server), `assets/logo.png` |
| Package checks (limits, URLs, publisher, icons, review cases and fields) | `test/chatgpt-plugin.test.ts` |
| Website, support, privacy, terms URLs (all four are required) | `/`, `/support`, `/privacy`, `/terms` |
| Domain check | `/.well-known/openai-apps-challenge` serves the `OPENAI_APPS_CHALLENGE` variable |

Field names, types and limits follow OpenAI's reference (checked 14 November 2026): [Upload and submit your plugin](https://developers.openai.com/plugins/deploy/submission) and [MCP authentication](https://developers.openai.com/plugins/build/plugins#configure-mcp-authentication). The upload validates types. For example, `tools_triggered` is one string with comma-separated tool names, not a list.

Build the ZIP from the package folder:

```bash
cd chatgpt-plugin && zip -r -X ../lebanon-course-planner-chatgpt.zip plugin.json mcp.json assets
```

## Steps for the owner

1. **Merge and deploy.** Production must serve `/public/mcp`, `/support` and `/terms` before the portal checks them.
2. **Verify your identity.** In the [OpenAI Platform](https://platform.openai.com/), open your organization's settings and complete **individual verification**. The directory shows the name from that verification. You need to be the organization owner, or have "Apps Management Write".
3. **Upload the package.** Go to Platform → **Plugins** → **Upload new or existing plugin**. Choose your verified developer identity and upload the ZIP. Then wait for the automatic metadata checks; if one flags something, send it to Claude. If the upload itself is rejected, fix the package and upload it again.
4. **Connect the server.**
   - URL: `https://lebanon-course-planner.vercel.app/public/mcp`
   - Authentication: **No authentication**
5. **Verify the domain.**
   1. The portal shows a token. In Vercel, open the project's Settings → Environment Variables and add `OPENAI_APPS_CHALLENGE` (Production) with that token, then redeploy. You can also send the token to Claude to do this; it isn't a secret.
   2. Check that https://lebanon-course-planner.vercel.app/.well-known/openai-apps-challenge shows the token, then click verify in the portal.
   3. OpenAI's docs don't say whether `*.vercel.app` hosts are accepted. If the portal refuses it, the fallback is a custom domain. That is a paid service, roughly $10–15 a year.
6. **Demo video.**
   - The package sets it as `review.demo_recording_url`.
   - A recording of the planner's live answers is in the repo at `public/demo/lebanon-course-planner-demo.mp4`, served at https://lebanon-course-planner.vercel.app/demo/lebanon-course-planner-demo.mp4. `scripts/demo/record-demo.cjs` re-records it (Playwright and ffmpeg).
   - It shows each question, the tool called and the server's real answer. It is **not** a ChatGPT session. If OpenAI's reviewers want to see the plugin inside ChatGPT, record that version as described below.
7. **Recording inside ChatGPT (if needed).**
   - Before the listing is approved, add the server to your own ChatGPT for the recording: chatgpt.com/plugins → **+** → **Add custom MCP server**, URL `https://lebanon-course-planner.vercel.app/public/mcp`, **No authentication**.
   - Follow the script below.
   - Upload the video as an unlisted YouTube video, or a Google Drive file shared with "anyone with the link".
8. **Check the review details.**
   - These come from `plugin.json`, and the dashboard shows them read-only:
     - the five positive and three negative test cases;
     - the demo video URL;
     - the "no payments" declaration (`commerce: false`);
     - the release notes.
   - To change them, edit the package and upload a new version.
   - No test credentials are needed.
9. **Submit, then publish.** Submit for review and accept the attestations. After approval, click **Publish plugin**.
10. **Point the website at the listing.** Send Claude the directory link, and the website's ChatGPT button will point to it.

## Demo video script (1–2 minutes)

1. In ChatGPT, start a chat and pick Lebanon Course Planner with **@**.
2. Ask: "Make me a Spring 2026-2027 schedule at AUB with CMPS 202, MATH 218 and ENGL 206, no classes before 10am." Show the options and that the answer credits Resis.
3. Ask: "Which technical electives count for CCE at AUB, and which are offered in Spring 2026-2027?"
4. Ask: "At AUB in Spring 2026-2027, can I take CRNs 20831 and 22102 together?" Show the clash on Tuesday and Thursday.
5. Ask: "Register me for CMPS 202 section L1." Show that it explains it can't register you.

## Review test cases

All of these were run against production on 9 November 2026.

| # | Prompt | Tool | Expected |
|---|---|---|---|
| 1 | Spring 2026-2027 schedule at AUB with CMPS 202, MATH 218 and ENGL 206, no classes before 10am | `generate_schedules` | Ranked options without clashes, none before 10:00, labs and recitations paired |
| 2 | CCE technical electives offered in Spring 2026-2027 | `search_courses` (`counts_for`) | CCE elective lists; offered electives such as EECE 311, 321, 338 |
| 3 | Prerequisites and content of EECE 338 | `get_course_info` | EECE 330 and STAT 230 or STAT 233, from the 2026–27 catalogue |
| 4 | Can I take CRNs 20831 and 22102 together? | `check_conflicts` | Clash on Tuesday and Thursday 11:00–12:15, plus the missing lab and recitation |
| 5 | CSC 243 sections at LAU Byblos, Fall 2026 | `get_sections` | Byblos sections 31 and 32 with times, instructors and seats |

Negative cases:
- **Registering for a course:** it has no registration tool.
- **Logging into AUBsis with a password:** it never takes passwords.
- **Saving a schedule:** this edition can't save.

CRNs and sections can change during a term. If OpenAI's review happens much later, re-run the cases first; Claude can update them.

## What reviewers look for, and where we stand

- **Tool annotations:** every tool in the edition sets `readOnlyHint: true`, `destructiveHint: false` and `openWorldHint: false` explicitly.
- **Privacy, terms and support:** each is a public page, linked in the manifest and from every page footer.
- **Rights to the data:**
  - René Adaimi shares Resis's data with this planner.
  - AUB gave permission by email (November 2026) to use its catalogue and department websites.
  - Keep both emails at hand in case a reviewer asks.
  - The planner stores and processes the data itself, with its own scheduling logic; it isn't a pass-through to another service.
- **Publisher shown on the website:** OpenAI requires the public URLs to identify the same publisher as the submission.
  - The pages name **Hatem Madi** (`PUBLISHER` in `src/http/pages.ts`) in the footer, the FAQ, the privacy page and the terms.
  - `developerName` and `author.name` in `plugin.json` match, and a test checks this.
  - The directory shows the name from your verified identity. If that name differs, change both.

## Not documented by OpenAI (as of November 2026)

- Which ChatGPT plans and countries can use directory plugins.
- How long review takes.
- Whether a listing gets a shareable link that opens it in ChatGPT.
