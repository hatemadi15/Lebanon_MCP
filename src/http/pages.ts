import type { Config } from '../config.js';
import { CARD_CSS, FONTS, SITE_CSS } from './styles.js';

export const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]!);

const BRAND = 'Lebanon Course Planner';
/** Who publishes the planner. ChatGPT's directory requires the public pages to name the same publisher as the plugin (developerName in chatgpt-plugin/plugin.json). */
export const PUBLISHER = 'Hatem Madi';
/** Where students write with questions, problems or privacy requests (shown in every page footer). */
export const SUPPORT_EMAIL = 'hbm07@mail.aub.edu';
/** Link-preview image (1200×630, in public/) for links shared in chats and posts. */
export const OG_IMAGE = '/og.png';
/** Where ChatGPT adds custom MCP servers. It has no pre-fill link, so the button copies the URL first. */
const CHATGPT_PLUGINS_URL = 'https://chatgpt.com/plugins';

/**
 * Claude's custom connector install link
 * (https://claude.com/docs/connectors/building/directory-vs-custom): opens the "Add custom
 * connector" dialog with the name and URL filled in. Nothing is added until the student confirms.
 */
export const claudeInstallUrl = (mcpUrl: string) =>
  `https://claude.ai/customize/connectors?modal=add-custom-connector&connectorName=${encodeURIComponent(BRAND)}&connectorUrl=${encodeURIComponent(mcpUrl)}`;

const DESCRIPTION =
  'A connector for Claude and ChatGPT that builds AUB and LAU timetables without clashes and knows the AUB catalogue.';

/** The cedar mark: three stacked timetable blocks and a trunk, on the brand tile. */
const MARK = `<svg class="mark" viewBox="0 0 64 64" aria-hidden="true" focusable="false"><rect width="64" height="64" rx="14" fill="#0F6B45"/><g fill="#fff" transform="translate(32 32) scale(.8) translate(-32 -30.5)"><rect x="22" y="8" width="20" height="8" rx="2.5"/><rect x="14" y="20" width="36" height="8" rx="2.5"/><rect x="6" y="32" width="52" height="8" rx="2.5"/><rect x="28.5" y="44" width="7" height="9" rx="2"/></g></svg>`;

const ICONS = {
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  x: '<path d="M7 7l10 10M17 7L7 17"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="3"/><path d="M4 7.5l8 5.5 8-5.5"/>',
  alert: '<circle cx="12" cy="12" r="9"/><path d="M12 7.5v5.5M12 16.5v.01"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>',
};
export type IconName = keyof typeof ICONS;

/** A small stroke icon that inherits the text colour. Decorative: always paired with text. */
export const icon = (name: IconName) =>
  `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${ICONS[name]}</svg>`;

/** "a, b, c or d" */
export const orList = (items: string[]) =>
  items.length <= 1 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} or ${items.at(-1)}`;

/**
 * Typographic apostrophes and quotation marks in the text of an HTML fragment: don't → don’t,
 * "x" → “x”. Tags and their attributes are left alone, and so is anything inside code or pre.
 */
export function smart(html: string): string {
  let literal = 0;
  return html
    .split(/(<[^>]*>)/)
    .map((part) => {
      if (part.startsWith('<')) {
        if (/^<(?:code|pre|script|style)\b/i.test(part)) literal++;
        else if (/^<\/(?:code|pre|script|style)>/i.test(part)) literal = Math.max(0, literal - 1);
        return part;
      }
      if (literal) return part;
      return part
        .replace(/(\w)'(?=\w)/g, '$1’')
        .replace(/(\w)'(?=[\s.,;:!?)]|$)/g, '$1’')
        .replace(/(^|[\s(])"(?=\S)/g, '$1“')
        .replace(/"/g, '”');
    })
    .join('');
}

/** The <head> tags every page shares. */
function headTags(fullTitle: string, css: string, extra = ''): string {
  return `<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light dark">
<meta name="theme-color" content="#f1ebdd" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#10110d" media="(prefers-color-scheme: dark)">
<title>${escapeHtml(fullTitle)}</title>
<link rel="icon" href="/icon.svg" type="image/svg+xml">
<link rel="preload" href="${FONTS.serif}" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="${FONTS.sans}" as="font" type="font/woff2" crossorigin>
<style>${css}</style>
<script src="/forms.js" defer></script>
${extra}`;
}

export interface PageOptions {
  /** Extra tags for <head>, e.g. a meta refresh. Must be trusted, escaped HTML. */
  head?: string;
  /** Wider slip, for pages with more to read. */
  wide?: boolean;
}

/** A focused single-slip page (sign-in steps and their results). */
export function page(title: string, body: string, opts: PageOptions = {}): string {
  const fullTitle = title === BRAND ? BRAND : `${title} · ${BRAND}`;
  return `<!doctype html>
<html lang="en">
<head>
${headTags(fullTitle, CARD_CSS, opts.head ?? '')}
</head>
<body>
<div class="shell">
<header class="brand">${MARK}<span>${BRAND}</span></header>
<main class="panel${opts.wide ? ' wide' : ''}">
${smart(body)}
</main>
<footer class="foot">${smart("Planning aid only. It can't register you for courses.")} Timetables from <a href="https://resis.org" target="_blank" rel="noopener">Resis</a> · <a href="/privacy" target="_blank" rel="noopener">Privacy</a> · <a href="mailto:${SUPPORT_EMAIL}">${SUPPORT_EMAIL}</a></footer>
</div>
</body>
</html>`;
}

interface SiteMeta {
  title: string;
  /** Path of this page, for its canonical and link-preview URLs. */
  path: string;
  description: string;
}

/** A page of the public website: sticky header, content, the printout's tail as footer, link-preview tags. */
function sitePage(config: Config, meta: SiteMeta, main: string): string {
  const fullTitle = meta.title === BRAND ? BRAND : `${meta.title} · ${BRAND}`;
  const base = escapeHtml(config.PUBLIC_BASE_URL);
  const pageUrl = `${base}${meta.path}`;
  const description = escapeHtml(meta.description);
  const preview = `<meta name="description" content="${description}">
<link rel="canonical" href="${pageUrl}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="${BRAND}">
<meta property="og:title" content="${escapeHtml(fullTitle)}">
<meta property="og:description" content="${description}">
<meta property="og:url" content="${pageUrl}">
<meta property="og:image" content="${base}${OG_IMAGE}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${BRAND}: plan a timetable that doesn't clash, in Claude and ChatGPT.">
<meta name="twitter:card" content="summary_large_image">`;
  return `<!doctype html>
<html lang="en">
<head>
${headTags(fullTitle, SITE_CSS, preview)}
</head>
<body>
<a class="skip" href="#main">Skip to content</a>
<header class="top">
<div class="wrap top-in">
<a class="brand" href="/">${MARK}<span>${BRAND}</span></a>
<nav class="nav" aria-label="Main"><a href="/#how">How it works</a><a href="/#setup">Set up</a><a href="/#faq">FAQ</a><a href="/privacy">Privacy</a></nav>
<a class="btn sm" href="/#setup">Get started</a>
</div>
</header>
<main id="main">
${smart(main)}
</main>
<footer class="site-foot">
<div class="wrap">
<p class="eor" aria-hidden="true">* * * End of schedule * * *</p>
<div class="foot-top">
<div><a class="brand" href="/">${MARK}<span>${BRAND}</span></a><p>Timetables without clashes for AUB and LAU students, in Claude and ChatGPT.</p></div>
<nav class="foot-nav" aria-label="Footer"><a href="/#setup">Set up</a><a href="/support">Support</a><a href="/privacy">Privacy</a><a href="/terms">Terms</a><a href="mailto:${SUPPORT_EMAIL}">Contact</a></nav>
</div>
<p class="legal">Made by ${PUBLISHER}. ${smart("Planning aid only. It can't register you for courses.")} Timetables from <a href="https://resis.org" target="_blank" rel="noopener">Resis</a>, built by René Adaimi. Not an official AUB or LAU service. Questions or problems: ${MAIL}</p>
<p class="colophon">Set in Young Serif, IBM Plex Sans and IBM Plex Mono, with notes in Caveat. Styled after the green-bar printouts class schedules used to come on.</p>
</div>
</footer>
</body>
</html>`;
}

const MAIL = `<a href="mailto:${SUPPORT_EMAIL}">${SUPPORT_EMAIL}</a>`;

/**
 * The example week on the home page: a real result from generate_schedules (AUB, Spring 2026-2027,
 * CMPS 202 + MATH 218 + ENGL 206, no class before 10:00), drawn as a week.
 */
const EXAMPLE = {
  term: 'Spring 2026-2027',
  constraint: 'No class before 10:00',
  option: 'Option 1 of 3',
  /** The sticky note on the printout: the request, as a student would jot it down. */
  note: 'Spring: CMPS 202, MATH 218, ENGL 206. Nothing before 10, please!',
  /** Hours shown, 10:00 to 17:00. */
  from: 10 * 60,
  to: 17 * 60,
  classes: [
    { course: 'CMPS 202', kind: 'Lecture', days: [1, 3], start: '11:00', end: '12:15', tone: 'a' },
    { course: 'CMPS 202', kind: 'Lab', days: [0], start: '14:00', end: '16:59', tone: 'a' },
    { course: 'MATH 218', kind: 'Lecture', days: [1, 3], start: '12:30', end: '13:45', tone: 'b' },
    { course: 'MATH 218', kind: 'Recitation', days: [3], start: '14:00', end: '14:50', tone: 'b' },
    { course: 'ENGL 206', kind: 'Lecture', days: [1, 3], start: '15:30', end: '16:45', tone: 'c' },
  ],
} as const;

const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
const minutesOf = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const percent = (x: number) => `${Math.round(x * 10000) / 100}%`;
const duration = (m: number) => (m >= 60 ? `${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}m` : ''}` : `${m}m`);
/** Keep course codes such as "EECE 338" on one line. */
const keepCodes = (text: string) => text.replace(/\b([A-Z]{2,5}) (\d{3}[A-Z]?)\b/g, '$1&nbsp;$2');

/** Short labels for section types, as a printout would show them. */
const KIND_SHORT: Record<string, string> = { Lecture: 'LEC', Lab: 'LAB', Recitation: 'REC' };
const TONE_CLASS = { a: 'hy', b: 'hp', c: 'hb' } as const;
/** A hand-drawn check mark (pen ink). */
const TICK = '<svg class="tick" viewBox="0 0 22 16" aria-hidden="true" focusable="false"><path d="M2 9.5c2 1.4 3.6 3 4.8 4.6C9.6 9.2 13.7 4.8 20 1.8"/></svg>';
/** A paperclip, drawn as one wire. */
const CLIP = '<svg class="clip" viewBox="0 0 28 70" aria-hidden="true" focusable="false"><path d="M9 20v32a5 5 0 0 0 10 0V13a8 8 0 0 0-16 0v41a11 11 0 0 0 22 0V22"/></svg>';
/** The highlighter lying next to the printout. */
const MARKER = `<svg class="marker" viewBox="0 0 300 60" aria-hidden="true" focusable="false"><rect x="18" y="15" width="40" height="30" rx="7" fill="#e7b51c"/><rect x="28" y="6" width="56" height="8" rx="4" fill="#e7b51c"/><rect x="46" y="13" width="170" height="34" rx="8" fill="#ffd84a"/><rect x="46" y="34" width="170" height="13" rx="6.5" fill="#000" opacity=".09"/><rect x="56" y="17.5" width="150" height="4.5" rx="2.25" fill="#fff" opacity=".55"/><path d="M214 13l27 5v24l-27 5z" fill="#24231e"/><path d="M241 20l18 3v14l-18 3z" fill="#3b3a33"/><path d="M259 24.5l15 1.5 7 7.5-22 2.5z" fill="#ffe680"/><path d="M274 26l7 7.5-8.5 1z" fill="#efc22c"/></svg>`;

function weekPreview(): string {
  const { from, to } = EXAMPLE;
  const span = to - from;
  const onDay = WEEKDAYS.map((_, d) =>
    EXAMPLE.classes.filter((c) => (c.days as readonly number[]).includes(d)).sort((a, b) => minutesOf(a.start) - minutesOf(b.start)),
  );
  const hours = Array.from({ length: span / 60 + 1 }, (_, i) => from / 60 + i);
  const times = hours.map((h, i) => `<span style="top:${percent(i / (hours.length - 1))}">${h}:00</span>`).join('');
  // The strokes appear one course at a time, the way a student works through a week with three
  // highlighters. Strokes are never quite straight, so each block is tilted a little.
  const stroke = new Map<string, number>();
  for (const c of EXAMPLE.classes) for (const d of c.days) stroke.set(`${c.course} ${c.kind} ${d}`, stroke.size);
  const tilts = ['-0.6deg', '0.4deg', '-0.3deg', '0.7deg', '-0.5deg', '0.3deg'];
  const columns = onDay
    .map((classes, d) => {
      const blocks = classes.map((c) => {
        const start = minutesOf(c.start);
        const length = minutesOf(c.end) - start;
        const i = stroke.get(`${c.course} ${c.kind} ${d}`) ?? 0;
        return `<div class="ev ${c.tone}${length < 60 ? ' short' : ''}" style="top:${percent((start - from) / span)};height:${percent(length / span)};--r:${tilts[i % tilts.length]};--i:${i}"><b>${c.course}</b><span>${KIND_SHORT[c.kind] ?? c.kind}</span></div>`;
      });
      return `<div class="tt-col">${blocks.join('')}</div>`;
    })
    .join('');
  const label = WEEKDAYS.map((day, d) =>
    onDay[d]!.length ? `${day}: ${onDay[d]!.map((c) => `${c.course} ${c.kind.toLowerCase()}, ${c.start} to ${c.end}`).join('; ')}` : `${day}: no classes`,
  ).join('. ');
  const daysOn = onDay.filter((c) => c.length).length;
  const noClasses = WEEKDAYS.filter((_, d) => !onDay[d]!.length);
  const longestGap = Math.max(
    0,
    ...onDay.flatMap((classes) => classes.slice(1).map((c, i) => minutesOf(c.start) - minutesOf(classes[i]!.end))),
  );
  return `<figure class="preview">
<p class="note"><span class="sr">Example request: </span>${keepCodes(EXAMPLE.note)}</p>
<div class="sheet"><div class="sheet-in">
<div class="sheet-head"><span>Schedule of classes</span><span>${EXAMPLE.term}</span></div>
<div class="sheet-meta"><span>${EXAMPLE.option}</span><span class="ok">${EXAMPLE.constraint}${TICK}</span></div>
<div class="tt" role="img" aria-label="Example week. ${label}.">
<span></span>${WEEKDAYS.map((d) => `<span class="tt-dn">${d.slice(0, 3)}</span>`).join('')}
<div class="tt-times">${times}</div>${columns}
</div>
<dl class="week-sum">
<div><dt>Days on campus</dt><dd>${daysOn}</dd></div>
<div><dt>No classes</dt><dd>${noClasses.map((d) => d.slice(0, 3)).join(', ') || 'None'}</dd></div>
<div><dt>Longest gap</dt><dd>${longestGap ? duration(longestGap) : 'None'}</dd></div>
</dl>
<div class="sheet-foot" aria-hidden="true"><span>${BRAND}</span><span>Page 1 of 1</span></div>
</div></div>
${MARKER}
<figcaption>An example result, drawn as a week. Sections from <a href="https://resis.org" target="_blank" rel="noopener">Resis</a>.</figcaption>
</figure>`;
}

/**
 * Small illustrations for the feature list: scraps of the same printout, taped next to each
 * feature. They are decoration (hidden from screen readers); the text beside them says it all.
 */
function scraps() {
  // The example week again, small, with the mornings struck through in pen.
  const from = 8 * 60;
  const span = 9 * 60;
  const week = EXAMPLE.classes
    .flatMap((c) =>
      c.days.map((d) => `<b class="${TONE_CLASS[c.tone]}" style="left:${d * 20}%;top:${percent((minutesOf(c.start) - from) / span)};height:${percent((minutesOf(c.end) - minutesOf(c.start)) / span)}"></b>`),
    )
    .join('');
  const ring =
    '<path d="M64 5C30 2 6 15 6 35c0 20 27 31 58 30 30-1 52-13 51-32C114 16 92 5 58 8" vector-effect="non-scaling-stroke"/>';
  return {
    week: `<div class="scrap mw" aria-hidden="true">
<div class="days"><i>Mon</i><i>Tue</i><i>Wed</i><i>Thu</i><i>Fri</i></div>
<div class="mw-g"><span class="hatch"></span>${week}</div>
<span class="hand">nothing before 10</span>
</div>`,
    catalogue: `<div class="scrap ct" aria-hidden="true">
<p class="ct-h">CCE · Technical electives</p>
<p><i>EECE 334</i><i>Program. Lang. Design</i><i>3</i></p>
<p class="on"><i>EECE 338</i><i>Theory of Computation</i><i>2</i></p>
<p><i>EECE 340</i><i>Signals and Systems</i><i>3</i></p>
<p><i>EECE 350</i><i>Computer Networks</i><i>3</i></p>
<svg class="arrow" viewBox="0 0 34 30"><path d="M32 27C28 15 19 8 4 6M4 6l8-3.5M4 6l6.5 6.5"/></svg>
<span class="hand">counts for CCE!</span>
</div>`,
    clash: `<div class="scrap cl" aria-hidden="true">
<div class="days"><i>Tue</i><i>Thu</i></div>
<div class="cl-g">
<span class="cl-t" style="top:0">10:00</span><span class="cl-t" style="top:25%">11:00</span><span class="cl-t" style="top:50%">12:00</span><span class="cl-t" style="top:75%">13:00</span>
<b class="hy" style="left:3%">CMPS 202</b><b class="hp" style="left:21%;top:29%">MATH 218</b>
<b class="hy" style="left:53%">CMPS 202</b><b class="hp" style="left:71%;top:29%">MATH 218</b>
<svg class="ring" style="left:0" viewBox="0 0 120 70" preserveAspectRatio="none">${ring}</svg>
<svg class="ring" style="left:50%" viewBox="0 0 120 70" preserveAspectRatio="none">${ring}</svg>
</div>
<p class="cl-f">CRN 20831 × 22102 · 11:00–12:15</p>
<span class="hand">clash!</span>
</div>`,
    saved: `<div class="scrap card sv" aria-hidden="true">
${CLIP}
<span class="hand sv-t">Plan A</span>
<p>Spring 2026-2027</p>
<p>CMPS 202 · MATH 218 · ENGL 206</p>
<p>3 days on campus</p>
<span class="hand sv-n">saved!</span>
</div>`,
  };
}

/** A rubber stamp, worn at the edges like the real thing. */
const STAMP = `<svg class="stamp" viewBox="0 0 300 124" aria-hidden="true" focusable="false"><defs><filter id="stamp-ink" x="-4%" y="-8%" width="108%" height="116%"><feTurbulence type="fractalNoise" baseFrequency=".04" numOctaves="2" seed="3" result="warp"/><feDisplacementMap in="SourceGraphic" in2="warp" scale="3.2" xChannelSelector="R" yChannelSelector="G" result="rough"/><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="1" seed="11" result="grit"/><feColorMatrix in="grit" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  -2.6 0 0 0 2.05" result="mask"/><feComposite in="rough" in2="mask" operator="in"/></filter></defs><g filter="url(#stamp-ink)" fill="none" stroke="currentColor"><rect x="7" y="7" width="286" height="110" rx="14" stroke-width="5.5"/><rect x="17.5" y="17.5" width="265" height="89" rx="7" stroke-width="1.8"/><text x="150" y="56" text-anchor="middle" fill="currentColor" stroke="none">CHECK BEFORE</text><text x="150" y="91" text-anchor="middle" fill="currentColor" stroke="none">YOU REGISTER</text></g></svg>`;

/** Questions answered on the home page and the support page. Answers are trusted HTML. */
const FAQ: [question: string, answer: string][] = [
  ['Can it register me for courses?', "No. It's a planning aid. Register through AUBsis or your university's system, and check sections, times and seats there first."],
  ['Is it an official AUB or LAU service?', `No. It's an independent project by ${PUBLISHER}. Timetables come from Resis, and AUB's catalogue is used with AUB's permission.`],
  ['Does it work for LAU?', 'Yes for timetables: LAU sections, times and seats come from Resis too. Program requirements and electives cover AUB for now.'],
  [
    "It won't let me add the connector.",
    "Some Claude plans allow only one custom connector, so remove one you don't use, or upgrade. In ChatGPT, if you don't see <strong>Add custom MCP server</strong>, your plan doesn't allow custom servers: use Claude instead.",
  ],
  ['What does it keep about me?', 'Nothing that identifies you, unless you sign in to save schedules. Then it keeps a hashed form of your email and the schedules you save. The <a href="/privacy">privacy page</a> has the details.'],
  ['How do I delete my data?', `Ask the assistant to delete your data: the <code>delete_my_data</code> tool removes your account record, saved schedules and sign-ins at once. Or email ${MAIL}.`],
  ['Something looks wrong. Who do I tell?', `Email ${MAIL} with the course, the term and what you expected to see.`],
];
const faqList = () => FAQ.map(([q, a]) => `<details><summary>${q}</summary><p>${a}</p></details>`).join('\n');

export function landingPage(config: Config): string {
  const url = escapeHtml(config.mcpUrl);
  const claude = escapeHtml(claudeInstallUrl(config.mcpUrl));
  const external = 'target="_blank" rel="noopener"';
  const ticket = (id: string) =>
    `<div class="ticket"><code id="${id}">${url}</code><button type="button" class="copy" data-copy="${url}" aria-controls="${id}" hidden>Copy</button></div>`;
  const fact = (title: string, text: string) => `<li>${TICK}<div><b>${title}</b><span>${text}</span></div></li>`;
  const feat = (n: string, title: string, text: string, tool: string, scrap: string) =>
    `<li class="feat"><span class="n">${n}</span><div><h3>${title}</h3><p>${text}</p><code class="tool">${tool}</code></div>${scrap}</li>`;
  const sticky = (tone: string, topic: string, text: string) =>
    `<div class="sticky ${tone}"><p class="label">${topic}</p><p class="q">“${keepCodes(text)}”</p></div>`;
  const head = (n: string, kicker: string, title: string, sub: string) =>
    `<div class="sec-head"><div><p class="kicker"><b>${n}</b>${kicker}</p><h2>${title}</h2></div>${sub ? `<p>${sub}</p>` : ''}</div>`;
  const scrap = scraps();
  return sitePage(
    config,
    { title: BRAND, path: '/', description: DESCRIPTION },
    `<section class="hero">
<div class="wrap hero-in">
<div>
<p class="kicker">For AUB and LAU students</p>
<h1><span>Plan a</span> <span>timetable that</span> <span><mark>doesn’t clash</mark></span></h1>
<p class="lead">A connector for Claude and ChatGPT. Tell it the courses you need and when you'd rather not have class, and it finds section combinations that fit. It also knows the AUB catalogue: electives for your major, prerequisites, and what a course covers.</p>
<div class="cta"><a class="btn" href="${claude}" ${external}>Add to Claude</a><a class="btn ghost" href="#chatgpt">Add to ChatGPT</a></div>
<div class="connector"><p class="label">Connector URL</p>${ticket('connector-url')}</div>
</div>
${weekPreview()}
</div>
</section>
<section class="facts" aria-label="At a glance">
<div class="wrap"><ul>
${fact('AUB and LAU', 'Timetables for both universities')}
${fact('No passwords', 'Never asks for your AUBsis or Resis login')}
${fact('Updated daily', 'Sections, times and seats from Resis')}
${fact('AUB catalogue', 'Majors, electives and prerequisites')}
</ul></div>
</section>
<section class="sec" id="how">
<div class="wrap">
${head('01', 'What it does', 'Work out your timetable in one chat', 'Ask in plain words. It searches the timetable, checks for clashes and reads the catalogue for you.')}
<ol class="feats" role="list">
${feat('01', 'Schedules that fit', "Give it your courses and your limits: no class before 10, no classes on Fridays, short gaps, open seats only. It returns combinations that don't clash, with fewer days on campus and shorter gaps first.", 'generate_schedules', scrap.week)}
${feat('02', 'Knows your program', 'Technical electives, focus areas, minors and General Education for AUB majors, with prerequisites and course descriptions.', 'get_program_requirements', scrap.catalogue)}
${feat('03', 'Checks your picks', 'Already have sections in mind? It checks them for clashes and builds the rest of the week around them.', 'check_conflicts', scrap.clash)}
${feat('04', 'Saves for later', 'Sign in with your university email to save a schedule and pick it up again in a new chat.', 'save_schedule', scrap.saved)}
</ol>
</div>
</section>
<section class="mat" id="setup">
<div class="wrap">
${head('02', 'Set up', 'Add it in a couple of minutes', 'Use the button for your assistant, or copy the connector URL and add it by hand. You only do this once.')}
<div class="connector wide"><p class="label">Connector URL</p>${ticket('connector-url-setup')}</div>
<div class="forms">
<article class="form" id="claude">
<div class="form-head"><h3>Claude</h3><span>One-click setup</span></div>
<a class="btn block" href="${claude}" ${external}>Open Claude with it filled in</a>
<ol class="steps" role="list">
<li>Click the button. Claude opens <strong>Add custom connector</strong> with the name and URL already filled in (sign in first if it asks).</li>
<li>If it asks about signing in, choose <strong>Sign in when needed</strong> (not "No sign-in").</li>
<li>Click <strong>Add</strong>, start a new chat, and ask away.</li>
</ol>
<p class="fine">By hand instead: in Claude, go to <strong>Customize → Connectors</strong>, click <strong>Add custom connector</strong>, and enter the name and the connector URL above.</p>
</article>
<article class="form" id="chatgpt">
<div class="form-head"><h3>ChatGPT</h3><span>Plans with custom connectors</span></div>
<a class="btn block ghost" href="${CHATGPT_PLUGINS_URL}" ${external} data-copy-url="${url}" data-note="chatgpt-note">Copy the URL and open ChatGPT</a>
<p class="copied" id="chatgpt-note" role="status"></p>
<ol class="steps" role="list">
<li>Click the button. It copies the connector URL and opens <strong>chatgpt.com/plugins</strong>.</li>
<li>Click <strong>+</strong>, then <strong>Add custom MCP server</strong>.</li>
<li>Name: <strong>Lebanon Course Planner</strong>. Paste the URL into <strong>Server URL</strong>.</li>
<li>Choose <strong>OAuth</strong>, accept the warning and create it.</li>
<li>In a chat, type <strong>@</strong> and pick <strong>Lebanon Course Planner</strong>.</li>
</ol>
<p class="fine">ChatGPT has no link that fills the form in for you, so the button copies the URL for you to paste.</p>
</article>
</div>
<aside class="icard">${CLIP}<h3>Saving schedules</h3><p>You don't need an account to plan. To save schedules, sign in with your university email and type the 6-digit code it sends you (check Junk if you don't see it). It never asks for your AUBsis or Resis password, and saved schedules are kept here, not in your Resis or AUBsis account.</p></aside>
</div>
</section>
<section class="sec">
<div class="wrap">
${head('03', 'Try it', 'Things to ask', 'Plain words work. Here are a few to start with.')}
<div class="notes">
${sticky('y', 'Schedules', 'Make me a Spring schedule with CMPS 202, MATH 218 and ENGL 206, no classes before 10')}
${sticky('p', 'Electives', 'Which technical electives count for CCE, and which ones are offered this term?')}
${sticky('b', 'Prerequisites', 'What are the prerequisites for EECE 338?')}
</div>
</div>
</section>
<section class="sec" id="data">
<div class="wrap">
${head('04', 'Sources', 'Where the data comes from', '')}
<div class="src">
<div><p class="label">Timetables</p><h3>Resis</h3><p>Class timetables (sections, times and seats) come from <a href="https://resis.org" target="_blank" rel="noopener">Resis</a>, built by René Adaimi, who shares its data with this planner. The planner checks Resis for updates every day.</p></div>
<div><p class="label">Programs and courses</p><h3>AUB catalogue</h3><p>Program requirements and course descriptions come from AUB's undergraduate catalogue and department websites, used with AUB's permission.</p></div>
<div class="verify">${STAMP}<p>Always check sections, times and seats on your university's system before you register.</p></div>
</div>
</div>
</section>
<section class="sec faq" id="faq">
<div class="wrap faq-in">
<div class="side"><p class="kicker"><b>05</b>FAQ</p><h2>Questions</h2><p>Something else? Email ${MAIL}.</p></div>
<div>
${faqList()}
</div>
</div>
</section>`,
  );
}

/** A reading page (privacy, terms, support), set on one long sheet of the printout. */
const docPage = (title: string, stamp: string, body: string) => `<article class="doc">
<div class="wrap">
<div class="page">
<div class="sheet-head"><span>${BRAND}</span><span>${stamp}</span></div>
<h1>${title}</h1>
${body}
</div>
</div>
</article>`;

export function privacyPage(config: Config): string {
  return sitePage(
    config,
    { title: 'Privacy', path: '/privacy', description: `What ${BRAND} stores, what it doesn't, and how to delete your data.` },
    docPage(
      'Privacy',
      'Last updated 30 December 2026',
      `<p class="lead">${BRAND} helps AUB and LAU students plan timetables without clashes in Claude and ChatGPT. It is an independent project by ${PUBLISHER}, not an official AUB or LAU service. Questions, problems or privacy requests: ${MAIL}.</p>
<div class="summary">
<p class="label">In short</p>
<ul>
<li>Planning works without signing in, and then we keep nothing that identifies you.</li>
<li>If you sign in to save schedules, we keep a hash of your email (not the address), when you signed in, and the schedules you save.</li>
<li>We never ask for passwords or connect to your Resis or AUBsis account.</li>
<li>You can delete everything at any time.</li>
</ul>
</div>
<h2>What we store</h2>
<p>Planning tools work without signing in, and then we keep nothing that identifies you. If you sign in to save schedules, we store:</p>
<ul>
<li>a keyed hash of your university email address (not the address itself) and its domain, such as mail.aub.edu;</li>
<li>when you first and last signed in;</li>
<li>the schedules you save: their names, terms and section numbers.</li>
</ul>
<p>To see how the planner is used, we also count how many times each tool is called each day, for example 40 schedule requests on 3 January. These counts say nothing about who made the calls or what they asked.</p>
<h2>What we don't store</h2>
<ul>
<li>Passwords: we never ask for them, and we never connect to your Resis or AUBsis account.</li>
<li>Your email address in readable form. Sign-in tokens are stored only as hashes.</li>
<li>Personal details in logs: no email addresses, IP addresses, tokens or schedule contents. Request logs record which tools were called, whether the request worked and how long it took, not what you asked.</li>
</ul>
<h2>Who else handles your data</h2>
<ul>
<li>Resend, our email provider, receives your address to send the sign-in email.</li>
<li>Resis, which provides the timetables, receives nothing about you: the planner only downloads timetables from it.</li>
<li>The service runs on Vercel, and its database on Supabase, both in Frankfurt, Germany.</li>
<li>Your conversations are handled by Claude or ChatGPT under their own privacy policies. This service only receives the requests their tools send, such as course codes and terms.</li>
</ul>
<h2>How long we keep it</h2>
<ul>
<li>Sign-in codes and links expire after 10 minutes, and a sign-in ends after 30 days without use. Expired sign-in data is deleted daily.</li>
<li>Saved schedules stay until you delete them.</li>
<li>To prevent abuse, we keep short-lived request counts keyed by a one-way hash of your network address, deleted within a day.</li>
</ul>
<h2>Deleting your data</h2>
<p>Ask the assistant to delete your data: the <code>delete_my_data</code> tool removes your account record, saved schedules and sign-ins at once. Or email ${MAIL}.</p>
<h2>Course information</h2>
<p>Class timetables come from <a href="https://resis.org" target="_blank" rel="noopener">Resis</a>, built by René Adaimi, who shares its data with this planner. Program and course descriptions come from AUB's catalogue and department websites, used with AUB's permission. Always check sections, times and seats on your university's system before you register.</p>`,
    ),
  );
}

export function supportPage(config: Config): string {
  return sitePage(
    config,
    { title: 'Support', path: '/support', description: `Help with ${BRAND}: setup, common questions and how to reach us.` },
    docPage(
      'Get help',
      'Support',
      `<p class="lead">Questions, problems or ideas: email ${MAIL}. If a section looks wrong or is missing, include the course, the term and what you expected to see.</p>
<h2>Setting it up</h2>
<p>Follow the steps on the <a href="/#setup">home page</a>. In Claude, the <strong>Add to Claude</strong> button opens the connector form with everything filled in. In ChatGPT, the button copies the connector URL for you to paste.</p>
<h2>Common questions</h2>
<div class="faq">
${faqList()}
</div>
<h2>Checking the information</h2>
<p>Timetables come from <a href="https://resis.org" target="_blank" rel="noopener">Resis</a> and are refreshed daily, and seats change quickly. Always check sections, times, seats and requirements on your university's system and with your advisor before you register.</p>
<h2>Your data</h2>
<p>The <a href="/privacy">privacy page</a> explains what we keep and how to delete it. The <a href="/terms">terms of use</a> explain how the planner may be used.</p>`,
    ),
  );
}

export function termsPage(config: Config): string {
  return sitePage(
    config,
    { title: 'Terms of use', path: '/terms', description: `The terms for using ${BRAND}.` },
    docPage(
      'Terms of use',
      'Last updated 14 November 2026',
      `<p class="lead">These terms cover the ${BRAND} website and connector ("the planner"). It is an independent project by ${PUBLISHER}, not an official AUB or LAU service. By using it, you agree to these terms. Questions: ${MAIL}.</p>
<h2>What the planner is</h2>
<p>A planning aid for AUB and LAU students. In Claude and ChatGPT, it searches class timetables, suggests schedules that don't clash, and answers questions about AUB's catalogue. It can't register you for courses, and it isn't connected to AUBsis, Banner or any university account.</p>
<h2>Check before you register</h2>
<p>Timetables, seats and catalogue information can be out of date or wrong, and an assistant can misread them. Always check sections, times, seats, prerequisites and program requirements on your university's systems and with your advisor before you register. Your registration decisions are your own.</p>
<h2>Where the information comes from</h2>
<p>Class timetables come from <a href="https://resis.org" target="_blank" rel="noopener">Resis</a>, built by René Adaimi, who shares its data with this planner. Program requirements and course descriptions come from AUB's undergraduate catalogue and department websites, used with AUB's permission. That content belongs to its owners: use it for your own planning, and don't copy it out of the planner in bulk.</p>
<h2>Using it fairly</h2>
<ul>
<li>Use the planner for your own course planning.</li>
<li>Don't overload it, scrape it or send automated bulk requests. Requests are rate-limited.</li>
<li>Don't try to get around its security or reach other people's data.</li>
</ul>
<p>We may limit or block access that breaks these rules.</p>
<h2>Accounts</h2>
<p>You only need an account to save schedules. You sign in with your university email and a one-time code; we never ask for a password. You can delete your account and everything it stores at any time: ask the assistant to delete your data (the <code>delete_my_data</code> tool), or email us. The <a href="/privacy">privacy page</a> explains what we store.</p>
<h2>Availability</h2>
<p>The planner is provided as is. It may change, be unavailable at times or stop, and features may be added or removed. We try to keep it accurate and running, but we can't guarantee either.</p>
<h2>Liability</h2>
<p>To the extent the law allows, we aren't responsible for losses that come from using the planner or relying on its information, such as a missed registration, a full section or a course that doesn't count toward your degree.</p>
<h2>Changes to these terms</h2>
<p>We may update these terms. The date at the top shows the current version, and using the planner after a change means you accept it.</p>`,
    ),
  );
}
