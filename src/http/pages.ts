import type { Config } from '../config.js';

export const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]!);

const BRAND = 'Lebanon Course Planner';
/** Where students write with questions, problems or privacy requests (shown in every page footer). */
export const SUPPORT_EMAIL = 'hbm07@mail.aub.edu';
export const FONT_URL = '/fonts/plus-jakarta-sans-latin-v12.woff2';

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

const CSS = `@font-face{font-family:"Plus Jakarta Sans";font-style:normal;font-weight:400 800;font-display:swap;src:url(${FONT_URL}) format("woff2")}
:root{--bg:#f3f5f2;--panel:#fff;--ink:#10241a;--muted:#4b5a52;--line:#d9e1dc;--field:#fff;--brand:#0f6b45;--brand-ink:#fff;--brand-hover:#0b5636;--ring:rgba(15,107,69,.25);--tint:#eaf3ee;--err:#b42318;--err-bg:#fdf0ee;--shadow:0 1px 2px rgba(16,36,26,.05),0 16px 40px -18px rgba(16,36,26,.18)}
@media (prefers-color-scheme:dark){:root{--bg:#0c1a14;--panel:#122219;--ink:#f2f7f4;--muted:#a3b3aa;--line:#26392e;--field:#0e1d15;--brand:#3dd68c;--brand-ink:#0c1a14;--brand-hover:#62e2a4;--ring:rgba(61,214,140,.3);--tint:#173126;--err:#ff8a7a;--err-bg:#2c1714;--shadow:none}}
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%}
body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.55 "Plus Jakarta Sans",ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;-webkit-font-smoothing:antialiased}
.shell{min-height:100vh;min-height:100dvh;display:flex;flex-direction:column;align-items:center;padding:clamp(28px,8vh,88px) 16px 28px}
.brand{display:flex;align-items:center;gap:10px;margin:0 0 24px;font-size:15px;font-weight:800;letter-spacing:-.01em;color:var(--ink);text-decoration:none}
.mark{width:28px;height:28px;flex:none}
.panel{width:100%;max-width:440px;padding:32px 28px;background:var(--panel);border:1px solid var(--line);border-radius:20px;box-shadow:var(--shadow)}
.panel.wide{max-width:600px}
.foot{max-width:440px;margin:20px 0 0;font-size:13px;color:var(--muted);text-align:center}
.foot a{color:inherit}
h1{margin:0 0 10px;font-size:28px;font-weight:800;line-height:1.15;letter-spacing:-.025em}
h2{margin:28px 0 8px;font-size:17px;font-weight:800;letter-spacing:-.01em}
p{margin:0 0 16px;color:var(--muted)}
strong{color:var(--ink);font-weight:700}
a{color:var(--brand)}
ol,ul{margin:0 0 16px;padding-left:20px;color:var(--muted)}
li{margin:0 0 6px}
.eyebrow{margin:0 0 10px;font-size:12px;font-weight:700;letter-spacing:.14em;text-transform:uppercase;color:var(--brand)}
.request{margin:20px 0 24px;padding:14px 16px;border-radius:14px;background:var(--tint)}
.request p{margin:0 0 8px;color:var(--ink)}
.request ul{display:grid;gap:6px;margin:0;padding:0;list-style:none;font-size:14px}
.request li{display:flex;gap:8px;margin:0}
.request .yes .icon{color:var(--brand)}
.icon{width:18px;height:18px;flex:none;margin-top:2px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
label{display:block;margin:0 0 8px;font-size:14px;font-weight:700}
input{display:block;width:100%;height:52px;padding:0 16px;border:1.5px solid var(--line);border-radius:12px;background:var(--field);color:var(--ink);font:inherit;font-size:17px;transition:border-color .15s,box-shadow .15s}
input::placeholder{color:var(--muted);opacity:.65}
input:focus{outline:none;border-color:var(--brand);box-shadow:0 0 0 4px var(--ring)}
input.code{height:64px;padding:0 0 0 .45em;font-size:30px;font-weight:700;letter-spacing:.45em;text-align:center;font-variant-numeric:tabular-nums}
button,.button{display:flex;align-items:center;justify-content:center;width:100%;min-height:52px;margin:16px 0 0;padding:0 20px;border:0;border-radius:12px;background:var(--brand);color:var(--brand-ink);font:inherit;font-size:16px;font-weight:700;text-decoration:none;cursor:pointer;transition:background .15s}
button:hover,.button:hover{background:var(--brand-hover)}
button:focus-visible,.button:focus-visible{outline:none;box-shadow:0 0 0 4px var(--ring)}
button[aria-disabled=true]{cursor:progress;opacity:.8}
.hint{margin:12px 0 0;font-size:13px}
.note,.alert{display:flex;gap:10px;padding:12px 14px;border-radius:12px;font-size:14px}
.note{margin:20px 0 0;background:var(--tint);color:var(--ink)}
.note .icon{color:var(--brand)}
.alert{margin:0 0 16px;background:var(--err-bg);color:var(--err);font-weight:600}
.status{display:grid;place-items:center;width:56px;height:56px;margin:0 0 18px;border-radius:16px;background:var(--tint);color:var(--brand)}
.status .icon{width:28px;height:28px;margin:0}
.status.bad{background:var(--err-bg);color:var(--err)}
code{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:.88em;overflow-wrap:anywhere}
.url{display:block;margin:0 0 16px;padding:12px 14px;border-radius:12px;background:var(--tint);color:var(--ink);font-size:14px}
.copy-row{display:flex;gap:8px;margin:0 0 16px}
.copy-row .url{flex:1;margin:0}
button.copy{width:auto;min-height:0;margin:0;padding:0 16px;font-size:14px}
[hidden]{display:none!important}
.hint+ol,.hint+ul{margin-top:8px}
@media (max-width:480px){.shell{padding:24px 16px 20px}.panel{padding:24px 20px;border-radius:16px}h1{font-size:25px}}
@media (prefers-reduced-motion:reduce){*{transition:none!important}}`;

export interface PageOptions {
  /** Extra tags for <head>, e.g. a meta refresh. Must be trusted, escaped HTML. */
  head?: string;
  /** Wider panel for reading pages (home, privacy). */
  wide?: boolean;
}

export function page(title: string, body: string, opts: PageOptions = {}): string {
  const fullTitle = title === BRAND ? BRAND : `${title} · ${BRAND}`;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light dark">
<meta name="theme-color" content="#f3f5f2" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#0c1a14" media="(prefers-color-scheme: dark)">
<title>${escapeHtml(fullTitle)}</title>
<link rel="icon" href="/icon.svg" type="image/svg+xml">
<link rel="preload" href="${FONT_URL}" as="font" type="font/woff2" crossorigin>
<style>${CSS}</style>
<script src="/forms.js" defer></script>
${opts.head ?? ''}
</head>
<body>
<div class="shell">
<header class="brand">${MARK}<span>${BRAND}</span></header>
<main class="panel${opts.wide ? ' wide' : ''}">
${body}
</main>
<footer class="foot">Planning aid only. It can't register you for courses. Timetables from <a href="https://resis.org" target="_blank" rel="noopener">Resis</a> · <a href="/privacy" target="_blank" rel="noopener">Privacy</a> · <a href="mailto:${SUPPORT_EMAIL}">${SUPPORT_EMAIL}</a></footer>
</div>
</body>
</html>`;
}

export function landingPage(config: Config): string {
  const url = escapeHtml(config.mcpUrl);
  return page(
    BRAND,
    `<p class="eyebrow">For AUB and LAU students</p>
<h1>Plan a timetable that doesn't clash</h1>
<p>A connector for Claude and ChatGPT. Tell it the courses you need and when you'd rather not have class, and it finds section combinations that fit. It also knows the AUB catalogue: electives for your major, prerequisites, and what a course covers.</p>
<h2>Connector URL</h2>
<div class="copy-row"><code class="url" id="connector-url">${url}</code><button type="button" class="copy" data-copy="${url}" aria-controls="connector-url" hidden>Copy</button></div>
<h2>Add it to Claude</h2>
<p class="hint">The free plan works.</p>
<ol>
<li>In Claude, go to <strong>Customize → Connectors</strong>.</li>
<li>Click <strong>Add custom connector</strong>.</li>
<li>Name: <strong>Lebanon Course Planner</strong>. URL: the connector URL above.</li>
<li>Choose <strong>Sign in when needed</strong> (not "No sign-in").</li>
<li>Click <strong>Add</strong>, start a new chat, and ask away.</li>
</ol>
<p class="hint">If you only see Name and URL fields, fill those in and click Add.</p>
<h2>Add it to ChatGPT</h2>
<p class="hint">On plans that allow custom connectors.</p>
<ol>
<li>Go to <strong>chatgpt.com/plugins</strong>, click <strong>+</strong>, then <strong>Add custom MCP server</strong>.</li>
<li>Name: <strong>Lebanon Course Planner</strong>. URL: the connector URL above.</li>
<li>Choose <strong>OAuth</strong>, accept the warning and create it.</li>
<li>In a chat, type <strong>@</strong> and pick <strong>Lebanon Course Planner</strong>.</li>
</ol>
<h2>Try asking</h2>
<ul>
<li>"Make me a Spring schedule with CMPS 202, MATH 218 and ENGL 206, no classes before 10"</li>
<li>"Which technical electives count for CCE, and which ones are offered this term?"</li>
<li>"What are the prerequisites for EECE 338?"</li>
</ul>
<h2>Saving schedules</h2>
<p>You don't need an account to plan. To save schedules, sign in with your university email and type the 6-digit code it sends you (check Junk if you don't see it). It never asks for your AUBsis or Resis password, and saved schedules are kept here, not in your Resis or AUBsis account.</p>
<h2>Where the data comes from</h2>
<p>Class timetables (sections, times and seats) come from <a href="https://resis.org" target="_blank" rel="noopener">Resis</a>, built by René Adaimi, who shares its data with this planner. Program requirements and course descriptions come from AUB's undergraduate catalogue and department websites, used with AUB's permission.</p>
<p>Always check sections, times and seats on your university's system before you register.</p>`,
    { wide: true },
  );
}

export function privacyPage(_config: Config): string {
  const mail = `<a href="mailto:${SUPPORT_EMAIL}">${SUPPORT_EMAIL}</a>`;
  return page(
    'Privacy',
    `<p class="eyebrow">Last updated 7 November 2026</p>
<h1>Privacy</h1>
<p>${BRAND} helps AUB and LAU students plan conflict-free timetables in Claude and ChatGPT. It is an independent project, not an official AUB or LAU service. Questions, problems or privacy requests: ${mail}.</p>
<h2>What we store</h2>
<p>Planning tools work without signing in, and then we keep nothing that identifies you. If you sign in to save schedules, we store:</p>
<ul>
<li>a keyed hash of your university email address (not the address itself) and its domain, such as mail.aub.edu;</li>
<li>when you first and last signed in;</li>
<li>the schedules you save: their names, terms and section numbers.</li>
</ul>
<h2>What we don't store</h2>
<ul>
<li>Passwords: we never ask for them, and we never connect to your Resis or AUBsis account.</li>
<li>Your email address in readable form. Sign-in tokens are stored only as hashes.</li>
<li>Personal details in logs: no email addresses, IP addresses, tokens or schedule contents.</li>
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
<p>Ask the assistant to delete your data: the <code>delete_my_data</code> tool removes your account record, saved schedules and sign-ins at once. Or email ${mail}.</p>
<h2>Course information</h2>
<p>Class timetables come from <a href="https://resis.org" target="_blank" rel="noopener">Resis</a>, built by René Adaimi, who shares its data with this planner. Program and course descriptions come from AUB's catalogue and department websites, used with AUB's permission. Always check sections, times and seats on your university's system before you register.</p>`,
    { wide: true },
  );
}
