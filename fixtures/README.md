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

## Resis samples

`resis/raw/` holds a small slice of the sample API responses that René Adaimi (Resis, resis.org) shared on 2026-11-06:
- **Semester lists** for AUB and LAU.
- **AUB Spring 2026-27, 10 courses:** EECE 230, MATH 201, ECON 212, CHEM 101L, BIOL 200, MECH 421, CMPS 208, CMPS 214, ENGL 206, PHYS 211.
- **LAU Fall 2026, 6 courses:** BIO 101, CHM 101, ENG 202, CSC 245, MTH 207, ECO 201.

The courses were chosen to cover real lecture/recitation links, a one-sided link, links to missing CRNs, and LAU's Beirut/Byblos split. `scripts/trim-resis-sample.ts` regenerates the slice from the full responses, which are not committed. `npm run fixture:build` turns them into `resis/aub-202720.json` and `resis/lau-202710.json`.

The data contains no e-mail addresses. It is Resis's parse of the universities' public schedules. Do not redistribute it outside this private repository.
