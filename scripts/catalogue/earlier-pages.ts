/**
 * Program pages the newest AUB catalogue lacks, taken from an earlier one and labelled with its year.
 *
 * AUB's 2026-27 catalogue has no Computer Science and Engineering (CSE) major, though its other pages
 * still refer to "the CSE Program". The 2025-26 Electrical and Computer Engineering page has it, next
 * to that year's CCE and ECE majors. Only the CSE parts are kept, because the 2026-27 catalogue has
 * the others. crawl-aub.ts skips a page once the newest catalogue has one of the same name.
 */
export interface EarlierPage {
  /** Catalogue year the page comes from, e.g. "2025-26". */
  year: string;
  url: string;
  /** The program the kept parts belong to, named the way the newest catalogue names majors. */
  program: string;
  /** Parts to keep: blocks after (or from) one heading, up to another heading. */
  parts: { after?: string; from?: string; until: string }[];
}

export const EARLIER_PAGES: EarlierPage[] = [
  {
    year: '2025-26',
    url: 'https://www.aub.edu.lb/Registrar/catalogue2025-26/ug/Pages/msfea-diem.aspx',
    program: 'Bachelor of Engineering (BE) Major: Computer Science and Engineering',
    parts: [
      { after: 'Computer Science and Engineering Program', until: 'Electrical and Computer Engineering Program' },
      // The pre-approved electives list the CSE major refers to is printed once, in the ECE part.
      { from: 'List of Pre-Approved Electives (CCE, CSE, and ECE)', until: 'Track and Minor in Artificial Intelligence' },
    ],
  },
];
