# Fixtures

`aub/raw/202710/` holds a handful of public AUB Banner "Dynamic Schedule" pages
for **Fall 2026-2027** (term `202710`), saved by hand on 2026-11-05 during
feasibility research (about 8 requests in total, identified by User-Agent).
`aub/202710.json` is generated from them with `npm run fixture:build` and is
what the server serves when `CATALOG_SOURCE=fixture` and what the tests use.

| File | Banner page |
|---|---|
| `terms.html` | `bwckschd.p_disp_dyn_sched` (term list) |
| `search-form.html` | `bwckgens.p_proc_term_date` (subjects for the term) |
| `listing-*.html` | `bwckschd.p_get_crse_unsec` for EECE 230, MATH 201, ECON 212 |
| `detail-11341.html` | `bwckschd.p_disp_detail_sched` (seats and restrictions for one CRN) |

Only one section (CRN 11341) has seat counts; the rest have `seats: null`.

**Redaction.** Instructor e-mail addresses in the original HTML were replaced
with `redacted@example.invalid`. The parser ignores e-mail links regardless.

**Copyright.** © American University of Beirut. Reproduced for non-commercial
testing purposes. AUB's website terms (https://www.aub.edu.lb/Pages/CopyRight.aspx)
allow non-commercial copies that carry the AUB copyright notice; republishing
requires AUB's written permission. Do not redistribute these files outside
this private repository.
