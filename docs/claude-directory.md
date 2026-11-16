# Listing in Claude's Connectors Directory

The website's **Add to Claude** button already adds the connector in one click, using Claude's install link. A directory listing adds discovery on top of that: students can find **Lebanon Course Planner** inside Claude and click **Connect**.

Requirements below are from Anthropic's docs as of 14 November 2026: claude.com/docs/directory/publish, and the connector pages under claude.com/docs/connectors/building/ (submission, review-criteria, authentication and lazy-authentication). Check them again before submitting.

## What we submit

The **full connector**, `https://lebanon-course-planner.vercel.app/mcp`. It is the same one the website's **Add to Claude** button installs.

- Every planning tool works without signing in.
- Saving asks for sign-in only when a student uses it. Anthropic calls this *lazy authentication*:
  - `save_schedule`, `get_saved_schedules` and `delete_my_data` answer a request without a valid token with HTTP 401.
  - The 401 carries a `WWW-Authenticate` header pointing to `/.well-known/oauth-protected-resource/mcp`.
  - Claude then shows a **Connect** card in the conversation, and retries the call after sign-in.
- Claude signs in with a Client ID Metadata Document (`https://claude.ai/oauth/mcp-oauth-client-metadata`). Claude picks that method because our sign-in server advertises both:
  - `client_id_metadata_document_supported: true`;
  - `"none"` in `token_endpoint_auth_methods_supported`.

### Reviewers and sign-in

Sign-in sends a one-time code to an AUB or LAU address, which Anthropic's reviewers can't receive. That doesn't block the submission:

- The portal asks for no credentials ("Don't put credentials in the portal").
- Submissions are scanned automatically and listed as **Community** connectors by default.
- Only if Anthropic escalates a listing to **Verified** review does a reviewer email to ask for test access. See [If a reviewer asks for test access](#if-a-reviewer-asks-for-test-access).

ChatGPT's directory works differently. OpenAI requires a reviewer login without email codes at submission, so ChatGPT gets the no-sign-in edition (`/public/mcp`, see `docs/chatgpt-plugin.md`).

### Tool rules

The tools meet the directory's tool rules:
- every tool has a title and explicit `readOnlyHint` and `destructiveHint` annotations;
- tool names are well under 64 characters;
- no tool mixes reading and writing.

The portal checks the read/write answer against these annotations. `save_schedule` (`readOnlyHint: false`) and `delete_my_data` (`destructiveHint: true`) make this connector **Read and write**.

## Who can submit

You need a **paid Claude plan** (Pro or above): free accounts can't submit. On Team or Enterprise, an Owner submits. The listing belongs to the account or organization you submit from.

## Steps

Go to **claude.ai/directory/manage** → **Submit new** → **MCP connector**, then:

1. **Connection:** Universal URL, `https://lebanon-course-planner.vercel.app/mcp`.
2. **Tools:** these sync automatically. There should be 13, and none should be flagged.
3. **Listing:**
   - **Name:** Lebanon Course Planner.
     - Not "RESIS MCP": Resis is René Adaimi's product, and this isn't an official Resis connector.
   - **One-liner (≤200 characters):** Plan AUB and LAU timetables without clashes, and look up AUB electives, prerequisites and program requirements.
   - **Description (≤2,000 characters):** the text under [Description](#description) below.
     - It is not the ChatGPT one: that one says the planner needs no sign-in.
   - **Categories:** Education, Productivity
   - **Docs URL:** https://lebanon-course-planner.vercel.app/
   - **Privacy policy:** https://lebanon-course-planner.vercel.app/privacy
   - **Support:** https://lebanon-course-planner.vercel.app/support (email hbm07@mail.aub.edu)
   - **Icon:** `chatgpt-plugin/assets/logo.png` (512 px)
   - **URL slug:** `lebanon-course-planner`. It can't be changed after publishing.
4. **Use cases** (shown to reviewers, not on the listing). All three work without sign-in; they were checked against production on 14 November 2026.

   | Use case | Example prompt |
   |---|---|
   | Build a timetable without clashes | Make me a Spring 2026-2027 schedule at AUB with CMPS 202, MATH 218 and ENGL 206, no classes before 10am. |
   | Find electives offered this term | Which technical electives count for Computer and Communications Engineering (CCE) at AUB, and which are offered in Spring 2026-2027? |
   | Look up a course's prerequisites | What are the prerequisites for EECE 338 at AUB, and what does the course cover? |

   - **Prerequisites:** None to connect: the planning tools work without signing in. Saving schedules asks for a one-time code sent to an AUB or LAU email address (@mail.aub.edu, @aub.edu.lb, @lau.edu or @lau.edu.lb).
   - **Read/write capabilities:** Read and write.
5. **Company:** you, as an individual.
6. **Authentication:**
   - **Authentication requirement:** Required when the server asks.
   - **Authentication methods:** OAuth sign-in, with **Client ID Metadata Document** as the OAuth client.
     - Anthropic recommends it over Dynamic Client Registration for directory traffic, because registration creates a new client on every connection.
     - The server still offers registration (`/register`) as a fallback.
   - **Additional request headers:** none.
7. **Data handling:**
   - **Personal health data:** No.
   - **Sponsored content:** No.
   - **Personal data:** only for students who sign in to save schedules. The planner keeps a keyed hash of their university email address, when they signed in, and their saved schedules, as the privacy page describes. `delete_my_data` removes all of it.
   - **Data sources:** timetables come from Resis, shared by René Adaimi. AUB's catalogue is used with AUB's permission.
8. **Test & launch:** confirm you've run every tool yourself.
   - Add the connector with the website's **Add to Claude** button (the same URL), and use the prompts below.
   - Sign in with your own university email for the three saving tools.
   - Run `delete_my_data` last: it deletes your own saved schedules.
   - Don't put credentials in the portal.
9. **Compliance:** read and accept the seven acknowledgments.
10. **Submit.** Anthropic scans the submission automatically and by default lists it as a **Community connector**. The portal shows the status. For escalations, email mcp-review@anthropic.com.

### Description

```
Lebanon Course Planner helps students at the American University of Beirut (AUB) and the Lebanese American University (LAU) plan their semester.

Tell it the courses you need and when you'd rather not have class, and it builds timetables that don't clash. Lectures stay paired with their labs and recitations, and you can ask for no early classes, days with no class, short gaps, a campus, or open seats only. Options with fewer days on campus and shorter gaps come first.

It also knows AUB's undergraduate catalogue: technical electives, focus areas, minors and General Education for each major, course descriptions and prerequisites, and which of those courses are offered this term.

Things you can ask:
- Make a schedule without clashes for a set of courses
- Check whether sections you picked clash
- See every section of a course, with times, instructors and seats
- Find electives that count for your major and are offered this term
- Look up a course's description and prerequisites
- Save a schedule and come back to it later

Where the data comes from: class timetables (sections, times and seats) come from Resis (resis.org), built by René Adaimi, who shares its data with this planner, and are refreshed daily. Program requirements and course descriptions come from AUB's undergraduate catalogue and department websites, used with AUB's permission. LAU timetables are included; LAU program requirements are not yet.

This is a planning aid, not an official AUB or LAU service. It can't register you for courses: always check sections, times and seats on your university's system before you register.

Planning needs no sign-in, and then it keeps nothing that identifies you. Saving schedules asks you to sign in with a one-time code sent to your AUB or LAU email. It then keeps a hash of that address (not the address itself) and the schedules you save, and you can delete everything at any time.
```

## One prompt per tool, for step 8

| Tool | Prompt |
|---|---|
| `list_terms` | Which AUB terms have timetables? |
| `search_courses` | Find CMPS courses in Spring 2026-2027 that start after 10:00. |
| `get_sections` | Show the sections of MATH 218 in Spring 2026-2027. |
| `check_conflicts` | Do CRNs 20831 and 22102 clash in Spring 2026-2027? |
| `generate_schedules` | Make me a Spring 2026-2027 schedule with CMPS 202, MATH 218 and ENGL 206, nothing before 10. |
| `find_programs` | Which AUB programs match "CCE"? |
| `get_program_requirements` | What are the technical electives for CCE? |
| `get_course_info` | What are the prerequisites for EECE 338? |
| `search_catalogue` | Which AUB courses mention machine learning? |
| `list_course_attributes` | Which General Education categories does AUB use? |
| `save_schedule` | Save option 1 as "Plan A". Claude asks you to sign in first. |
| `get_saved_schedules` | Show my saved schedules. |
| `delete_my_data` | Delete all my data from Lebanon Course Planner. Run this last. |

## If a reviewer asks for test access

Sign-in only accepts AUB and LAU addresses (`AUTH_EMAIL_DOMAINS`), so a reviewer can't sign in as things stand.

Forward the reviewer's email to Claude. The simplest option is to let that reviewer's own address sign in for the review period. The code then goes to their own inbox, and no password is shared. That changes who can sign in, so it needs the owner's approval first; nothing is built for it yet.

## After it's listed

Send Claude the directory link. The website can then mention the listing next to **Add to Claude**.
