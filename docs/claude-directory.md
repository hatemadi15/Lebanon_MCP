# Listing in Claude's Connectors Directory

The website's **Add to Claude** button already adds the full connector in one click, using Claude's install link. A directory listing adds discovery on top of that: students can find **Lebanon Course Planner** inside Claude and click **Connect**.

Requirements below are from Anthropic's docs as of November 2026 (claude.com/docs/directory/publish, .../connectors/building/submission and .../review-criteria). Check them again before submitting.

## What we submit

The **no-sign-in edition**, `https://lebanon-course-planner.vercel.app/public/mcp`, with authentication **None**. It is the same one we submit to ChatGPT.

- It has every planning tool: schedules, clash checks, sections, programs, electives and prerequisites.
- It has no saved schedules and keeps nothing about anyone.
- Reviewers need a working test account for servers with sign-in. Ours sends a code to a university email, which a reviewer can't receive. With no sign-in, no test account is needed.
- Students who want saved schedules still use **Add to Claude** on the website, which adds the full connector with sign-in.

The tools already meet the directory's tool rules:
- every tool has a title and explicit `readOnlyHint` and `destructiveHint` annotations;
- tool names are well under 64 characters;
- no tool mixes reading and writing.

## Who can submit

You need a **paid Claude plan** (Pro or above): free accounts can't submit. On Team or Enterprise, an Owner submits. The listing belongs to the account or organization you submit from.

## Steps

Go to **claude.ai/directory/manage** → **Submit new** → **MCP connector**, then:

1. **Connection:** `https://lebanon-course-planner.vercel.app/public/mcp`
2. **Tools:** these sync automatically. There should be 10, and none should be flagged.
3. **Listing:**
   - **Name:** Lebanon Course Planner
   - **One-liner (≤200 characters):** Plan AUB and LAU timetables without clashes, and look up AUB electives, prerequisites and program requirements.
   - **Description (≤2,000 characters):** use the `longDescription` in `chatgpt-plugin/plugin.json`.
   - **Categories:** Education, Productivity
   - **Docs URL:** https://lebanon-course-planner.vercel.app/
   - **Privacy policy:** https://lebanon-course-planner.vercel.app/privacy
   - **Support:** https://lebanon-course-planner.vercel.app/support (email hbm07@mail.aub.edu)
   - **Icon:** `chatgpt-plugin/assets/logo.png` (512 px)
   - **URL slug:** `lebanon-course-planner`. It can't be changed after publishing.
4. **Use cases:**
   - "Make me a Spring 2026-2027 schedule at AUB with CMPS 202, MATH 218 and ENGL 206, no classes before 10."
   - "Which technical electives count for CCE at AUB, and which are offered this term?"
   - "What are the prerequisites for EECE 338?"
   - "Is EECE 503F offered this semester?"
5. **Company:** you, as an individual.
6. **Authentication:** None.
7. **Data handling:**
   - No personal data is collected in this edition.
   - No health data and no sponsored content.
   - Timetables come from Resis, shared by René Adaimi. AUB's catalogue is used with AUB's permission.
8. **Test & launch:** add the `/public/mcp` URL as a custom connector in your own Claude (no sign-in) and run each tool once (prompts below).
9. **Compliance:** read and accept the seven acknowledgments.
10. **Submit.** Anthropic scans the submission automatically. By default it is listed as a **Community connector**; some submissions also get a human review. The portal shows the status. For escalations, email mcp-review@anthropic.com.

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

## After it's listed

Send Claude the directory link. The website can then mention the listing next to **Add to Claude**.
