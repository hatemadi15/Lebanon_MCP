import type { Config } from '../config.js';

export const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]!);

const BRAND = 'Lebanon Course Planner';
/** Where students write with questions, problems or privacy requests (shown in every page footer). */
export const SUPPORT_EMAIL = 'hbm07@mail.aub.edu';
export const FONT_URL = '/fonts/plus-jakarta-sans-latin-v12.woff2';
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
  'A free connector for Claude and ChatGPT that builds clash-free timetables for AUB and LAU students and knows the AUB catalogue.';

/** The cedar mark: three stacked timetable blocks and a trunk, on the brand tile. */
const MARK = `<svg class="mark" viewBox="0 0 64 64" aria-hidden="true" focusable="false"><rect width="64" height="64" rx="14" fill="#0F6B45"/><g fill="#fff" transform="translate(32 32) scale(.8) translate(-32 -30.5)"><rect x="22" y="8" width="20" height="8" rx="2.5"/><rect x="14" y="20" width="36" height="8" rx="2.5"/><rect x="6" y="32" width="52" height="8" rx="2.5"/><rect x="28.5" y="44" width="7" height="9" rx="2"/></g></svg>`;

const ICONS = {
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  x: '<path d="M7 7l10 10M17 7L7 17"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="3"/><path d="M4 7.5l8 5.5 8-5.5"/>',
  alert: '<circle cx="12" cy="12" r="9"/><path d="M12 7.5v5.5M12 16.5v.01"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>',
  calendar: '<rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
  cap: '<path d="M2.5 9.5L12 5l9.5 4.5L12 14z"/><path d="M6.5 11.6v4.4c0 1.4 2.5 3 5.5 3s5.5-1.6 5.5-3v-4.4M21.5 9.5v5"/>',
  shield: '<path d="M12 3.2l7.2 2.9v5.4c0 4.3-3 8-7.2 9.3-4.2-1.3-7.2-5-7.2-9.3V6.1z"/><path d="M8.9 12.2l2.2 2.2 4.1-4.2"/>',
  bookmark: '<path d="M7 3.5h10a1.5 1.5 0 0 1 1.5 1.5v15.5L12 16.4l-6.5 4.1V5A1.5 1.5 0 0 1 7 3.5z"/>',
  tag: '<path d="M3.5 12.3V5A1.5 1.5 0 0 1 5 3.5h7.3l8.2 8.2a1.5 1.5 0 0 1 0 2.1l-6.7 6.7a1.5 1.5 0 0 1-2.1 0z"/><circle cx="8.3" cy="8.3" r="1.4"/>',
  lock: '<rect x="4.5" y="10.5" width="15" height="10" rx="2.5"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3"/>',
  refresh: '<path d="M19.5 12A7.5 7.5 0 0 1 6.3 16.9M4.5 12A7.5 7.5 0 0 1 17.7 7.1"/><path d="M17.9 3.6v3.6h-3.6M6.1 20.4v-3.6h3.6"/>',
  book: '<path d="M4.5 19V5.5A2.5 2.5 0 0 1 7 3h12.5v13.5H7A2.5 2.5 0 0 0 4.5 19a2.5 2.5 0 0 0 2.5 2h12.5"/>',
};
export type IconName = keyof typeof ICONS;

/** A small stroke icon that inherits the text colour. Decorative: always paired with text. */
export const icon = (name: IconName) =>
  `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${ICONS[name]}</svg>`;

/** "a, b, c or d" */
export const orList = (items: string[]) =>
  items.length <= 1 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} or ${items.at(-1)}`;

/** Font, colour tokens (light and dark) and base text styles, shared by every page. */
const BASE_CSS = `@font-face{font-family:"Plus Jakarta Sans";font-style:normal;font-weight:400 800;font-display:swap;src:url(${FONT_URL}) format("woff2")}
:root{--bg:#f3f5f2;--panel:#fff;--ink:#10241a;--muted:#4b5a52;--line:#d9e1dc;--field:#fff;--brand:#0f6b45;--brand-ink:#fff;--brand-hover:#0b5636;--ring:rgba(15,107,69,.25);--tint:#eaf3ee;--err:#b42318;--err-bg:#fdf0ee;--shadow:0 1px 2px rgba(16,36,26,.05),0 16px 40px -18px rgba(16,36,26,.18)}
@media (prefers-color-scheme:dark){:root{--bg:#0c1a14;--panel:#122219;--ink:#f2f7f4;--muted:#a3b3aa;--line:#26392e;--field:#0e1d15;--brand:#3dd68c;--brand-ink:#0c1a14;--brand-hover:#62e2a4;--ring:rgba(61,214,140,.3);--tint:#173126;--err:#ff8a7a;--err-bg:#2c1714;--shadow:none}}
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%}
body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.55 "Plus Jakarta Sans",ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;-webkit-font-smoothing:antialiased}`;

/** The focused card used by the sign-in pages. */
const CARD_CSS = `.shell{min-height:100vh;min-height:100dvh;display:flex;flex-direction:column;align-items:center;padding:clamp(28px,8vh,88px) 16px 28px}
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

const CSS = `${BASE_CSS}\n${CARD_CSS}`;

/** The public website (home and privacy): header, sections and footer. */
const SITE_CSS = `${BASE_CSS}
:root{--glow:rgba(15,107,69,.11);--grid:rgba(16,36,26,.06);--head:rgba(243,245,242,.86);--a-bg:#e1f1e7;--a-line:#0f6b45;--a-ink:#0b4430;--b-bg:#e4ecfa;--b-line:#3366cc;--b-ink:#1b3a73;--c-bg:#fbefd9;--c-line:#c27a0e;--c-ink:#663e05}
@media (prefers-color-scheme:dark){:root{--glow:rgba(61,214,140,.1);--grid:rgba(242,247,244,.05);--head:rgba(12,26,20,.86);--a-bg:rgba(61,214,140,.15);--a-line:#3dd68c;--a-ink:#c8f3dc;--b-bg:rgba(122,167,255,.16);--b-line:#7aa7ff;--b-ink:#d6e4ff;--c-bg:rgba(240,180,80,.15);--c-line:#f0b450;--c-ink:#fbe6c2}}
html{scroll-behavior:smooth}
[id]{scroll-margin-top:84px}
[hidden]{display:none!important}
a{color:var(--brand)}
strong{font-weight:700;color:var(--ink)}
code{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:.9em}
p{margin:0 0 16px}
h1,h2,h3{margin:0;font-weight:800;color:var(--ink);text-wrap:balance}
p,li,small{text-wrap:pretty}
h1{margin:0 0 20px;font-size:clamp(38px,5.6vw,60px);line-height:1.03;letter-spacing:-.038em}
h2{margin:0 0 14px;font-size:clamp(28px,3.4vw,40px);line-height:1.1;letter-spacing:-.03em}
h3{margin:0 0 8px;font-size:18px;line-height:1.3;letter-spacing:-.012em}
.icon{width:20px;height:20px;flex:none;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
.mark{width:30px;height:30px;flex:none}
.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
.wrap{width:100%;max-width:1160px;margin:0 auto;padding:0 clamp(16px,4vw,32px)}
.skip{position:absolute;left:16px;top:-60px;z-index:20;padding:10px 16px;border-radius:10px;background:var(--brand);color:var(--brand-ink);font-weight:700;text-decoration:none}
.skip:focus{top:12px}
.top{position:sticky;top:0;z-index:10;border-bottom:1px solid var(--line);background:var(--bg);background:var(--head);-webkit-backdrop-filter:saturate(1.5) blur(14px);backdrop-filter:saturate(1.5) blur(14px)}
.top-in{display:flex;align-items:center;height:66px}
.brand{display:inline-flex;align-items:center;gap:11px;font-size:16px;font-weight:800;letter-spacing:-.015em;color:var(--ink);text-decoration:none}
.nav{display:flex;gap:2px;margin-left:auto}
.nav a{padding:8px 12px;border-radius:9px;color:var(--muted);font-size:14.5px;font-weight:600;text-decoration:none;transition:color .15s,background .15s}
.nav a:hover{color:var(--ink);background:var(--tint)}
.top .btn{margin-left:14px}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:50px;padding:0 24px;border:1px solid transparent;border-radius:12px;background:var(--brand);color:var(--brand-ink);font:inherit;font-size:16px;font-weight:700;line-height:1;text-decoration:none;white-space:nowrap;cursor:pointer;transition:background .15s,border-color .15s}
.btn:hover{background:var(--brand-hover)}
.btn.ghost{border-color:var(--line);background:var(--panel);color:var(--ink)}
.btn.ghost:hover{border-color:var(--muted)}
.btn.sm{min-height:40px;padding:0 16px;border-radius:10px;font-size:14.5px}
.btn:focus-visible,.copy:focus-visible,.nav a:focus-visible,.brand:focus-visible,.foot-nav a:focus-visible{outline:none;box-shadow:0 0 0 4px var(--ring)}
.eyebrow{margin:0 0 14px;font-size:12.5px;font-weight:800;letter-spacing:.14em;text-transform:uppercase;color:var(--brand)}
.lead{max-width:34em;margin:0 0 30px;font-size:clamp(17px,1.5vw,19px);line-height:1.6;color:var(--muted)}
.label{margin:0 0 8px;font-size:13.5px;font-weight:700;color:var(--muted)}
.pill{display:inline-flex;align-items:center;padding:5px 11px;border-radius:999px;background:var(--tint);color:var(--brand);font-size:12.5px;font-weight:700;line-height:1.2;white-space:nowrap}
.tile{display:grid;place-items:center;width:44px;height:44px;flex:none;border-radius:13px;background:var(--tint);color:var(--brand)}
.tile .icon{width:22px;height:22px}
.card{border:1px solid var(--line);border-radius:20px;background:var(--panel);box-shadow:var(--shadow)}
.urlbar{display:flex;align-items:center;gap:10px;padding:6px 6px 6px 16px;border:1px solid var(--line);border-radius:14px;background:var(--panel);box-shadow:var(--shadow)}
.urlbar code{flex:1;min-width:0;padding:7px 0;color:var(--ink);font-size:14px;overflow-wrap:anywhere}
.copy{flex:none;min-height:40px;margin:0;padding:0 18px;border:0;border-radius:10px;background:var(--tint);color:var(--brand);font:inherit;font-size:14px;font-weight:700;cursor:pointer;transition:background .15s,color .15s}
.copy:hover{background:var(--brand);color:var(--brand-ink)}
.hero{position:relative;isolation:isolate;overflow:hidden;padding:clamp(44px,7vw,92px) 0 clamp(56px,7vw,96px)}
.hero::before{content:"";position:absolute;inset:0;z-index:-1;background:radial-gradient(620px 440px at 78% 28%,var(--glow),transparent 70%),linear-gradient(var(--grid) 1px,transparent 1px) 0 0/48px 48px,linear-gradient(90deg,var(--grid) 1px,transparent 1px) 0 0/48px 48px;-webkit-mask-image:radial-gradient(ellipse 75% 85% at 72% 32%,#000 30%,transparent 78%);mask-image:radial-gradient(ellipse 75% 85% at 72% 32%,#000 30%,transparent 78%)}
.hero-in{display:grid;gap:clamp(44px,6vw,72px);align-items:center}
.cta{display:flex;flex-wrap:wrap;gap:12px;margin:0 0 32px}
.connector{max-width:540px}
.preview{min-width:0;margin:0}
.ask{width:fit-content;max-width:90%;margin:0 0 14px auto;padding:13px 17px;border-radius:20px 20px 6px 20px;background:var(--ink);color:var(--panel);font-size:14.5px;font-weight:500;line-height:1.45;box-shadow:var(--shadow)}
.week{padding:20px 20px 18px}
.week-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;margin:0 0 16px}
.week-head strong{display:block;font-size:15.5px}
.week-head small{display:block;font-size:13px;color:var(--muted)}
.tt{display:grid;grid-template-columns:40px repeat(5,minmax(0,1fr));column-gap:6px}
.tt-dn{padding:0 0 8px;font-size:12px;font-weight:700;color:var(--muted);text-align:center}
.tt-times{position:relative}
.tt-times span{position:absolute;right:4px;font-size:10.5px;line-height:1;color:var(--muted);font-variant-numeric:tabular-nums;transform:translateY(-50%)}
.tt-col{position:relative;height:322px;border-radius:10px;background:linear-gradient(var(--line) 1px,transparent 1px) 0 0/100% calc(100% / 7) var(--bg)}
.ev{position:absolute;left:3px;right:3px;display:flex;flex-direction:column;gap:2px;padding:6px 6px 6px 8px;border-left:3px solid;border-radius:7px;font-size:11px;line-height:1.25;overflow:hidden}
.ev b{font-size:12px;font-weight:800;white-space:nowrap}
.ev span{white-space:nowrap;opacity:.85}
.ev.short{padding-block:3px;gap:0}
.ev.a{border-color:var(--a-line);background:var(--a-bg);color:var(--a-ink)}
.ev.b{border-color:var(--b-line);background:var(--b-bg);color:var(--b-ink)}
.ev.c{border-color:var(--c-line);background:var(--c-bg);color:var(--c-ink)}
.week-sum{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));margin:18px 0 0;padding:16px 0 0;border-top:1px solid var(--line)}
.week-sum div+div{padding-left:16px;border-left:1px solid var(--line)}
.week-sum dt{font-size:12.5px;color:var(--muted)}
.week-sum dd{margin:2px 0 0;font-size:17px;font-weight:800;letter-spacing:-.01em;color:var(--ink)}
.preview figcaption{margin:12px 4px 0;font-size:13px;color:var(--muted)}
.preview figcaption a{color:inherit}
.facts{border-block:1px solid var(--line);background:var(--panel)}
.facts ul{display:grid;margin:0;padding:0;list-style:none}
.facts li{display:flex;align-items:center;gap:14px;padding:22px 0}
.facts strong{display:block;font-size:15px}
.facts small{display:block;font-size:13.5px;line-height:1.45;color:var(--muted)}
.sec{padding:clamp(64px,8vw,108px) 0}
.sec.alt{border-block:1px solid var(--line);background:var(--panel)}
.sec-head{max-width:660px;margin:0 0 clamp(28px,4vw,48px)}
.sec-head p:last-child{margin:0;font-size:17px;color:var(--muted)}
.grid{display:grid;gap:16px}
.feat{padding:26px;border:1px solid var(--line);border-radius:20px;background:var(--panel)}
.feat .tile{margin:0 0 18px}
.feat p{margin:0;color:var(--muted)}
.feat a{color:var(--brand)}
.setup-url{max-width:660px;margin:0 0 28px}
.howto{padding:28px;border:1px solid var(--line);border-radius:20px;background:var(--bg)}
.howto-head{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;margin:0 0 22px}
.howto-head h3{margin:0;font-size:21px}
.howto-head .pill{background:var(--panel);border:1px solid var(--line);color:var(--muted)}
.steps{display:grid;gap:14px;margin:0;padding:0;list-style:none;counter-reset:step}
.steps li{position:relative;padding:2px 0 0 44px;color:var(--muted);counter-increment:step}
.steps li::before{content:counter(step);position:absolute;top:0;left:0;display:grid;place-items:center;width:29px;height:29px;border-radius:50%;background:var(--brand);color:var(--brand-ink);font-size:13.5px;font-weight:800}
.fine{margin:20px 0 0;font-size:14px;color:var(--muted)}
.btn.block{display:flex;width:100%;margin:0 0 22px}
.copied{margin:-12px 0 20px;font-size:14px;font-weight:600;color:var(--brand)}
.copied:empty{display:none}
.callout{display:flex;align-items:flex-start;gap:14px;margin:20px 0 0;padding:18px 20px;border-radius:16px;background:var(--tint);color:var(--ink)}
.callout .icon{margin-top:2px;color:var(--brand)}
.callout p{margin:0}
.prompt{display:flex;flex-direction:column;align-items:flex-start;gap:14px;padding:24px;border:1px solid var(--line);border-radius:20px;background:var(--panel)}
.sec.alt .feat,.sec.alt .prompt{background:var(--bg)}
.prompt p{margin:0;font-size:17px;font-weight:600;line-height:1.45;color:var(--ink)}
.faq-in{display:grid;gap:28px}
.faq-in .sec-head{margin:0}
.faq details{border-bottom:1px solid var(--line)}
.faq details:first-child{border-top:1px solid var(--line)}
.faq summary{display:flex;align-items:center;justify-content:space-between;gap:16px;padding:20px 0;font-size:17px;font-weight:700;cursor:pointer;list-style:none}
.faq summary::-webkit-details-marker{display:none}
.faq summary::after{content:"";flex:none;width:9px;height:9px;margin:0 6px 4px 0;border-right:2px solid var(--muted);border-bottom:2px solid var(--muted);transform:rotate(45deg);transition:transform .2s}
.faq details[open] summary::after{margin-bottom:-4px;transform:rotate(-135deg)}
.faq summary:focus-visible{outline:2px solid var(--brand);outline-offset:4px;border-radius:6px}
.faq details p{max-width:40em;margin:-4px 0 20px;color:var(--muted)}
.doc{padding:clamp(48px,7vw,84px) 0 clamp(64px,8vw,108px)}
.doc .wrap{max-width:780px}
.doc h1{font-size:clamp(36px,4.8vw,48px)}
.doc h2{margin:44px 0 12px;font-size:22px;letter-spacing:-.018em}
.doc p,.doc li{color:var(--muted)}
.doc ul{margin:0 0 16px;padding-left:22px}
.doc li{margin:0 0 8px;padding-left:4px}
.doc li::marker{color:var(--brand)}
.summary{margin:8px 0 0;padding:22px 24px;border:1px solid var(--line);border-radius:18px;background:var(--panel)}
.summary .label{margin:0 0 10px;color:var(--brand);font-size:12.5px;letter-spacing:.14em;text-transform:uppercase}
.summary ul{margin:0}
.summary li:last-child{margin:0}
.site-foot{padding:52px 0 40px;border-top:1px solid var(--line);background:var(--panel)}
.foot-top{display:flex;flex-wrap:wrap;justify-content:space-between;gap:28px;margin:0 0 32px}
.foot-top p{max-width:30em;margin:12px 0 0;font-size:14.5px;color:var(--muted)}
.foot-nav{display:flex;flex-wrap:wrap;align-items:flex-start;gap:10px 28px}
.foot-nav a{border-radius:6px;color:var(--ink);font-size:14.5px;font-weight:600;text-decoration:none}
.foot-nav a:hover{color:var(--brand)}
.legal{margin:0;padding:22px 0 0;border-top:1px solid var(--line);font-size:13.5px;color:var(--muted)}
.legal a{color:inherit}
@media (min-width:600px){.facts ul{grid-template-columns:repeat(2,minmax(0,1fr));column-gap:32px}}
@media (min-width:720px){.grid.two{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media (min-width:900px){.grid.three{grid-template-columns:repeat(3,minmax(0,1fr))}.faq-in{grid-template-columns:minmax(0,.8fr) minmax(0,1.2fr);gap:64px}}
@media (min-width:1000px){.hero-in{grid-template-columns:minmax(0,1.04fr) minmax(0,1fr)}.facts ul{grid-template-columns:repeat(4,minmax(0,1fr))}}
@media (max-width:599px){.facts li+li{border-top:1px solid var(--line)}}
@media (max-width:820px){.nav{display:none}.top .btn{margin-left:auto}}
@media (max-width:560px){.top-in{height:60px}.brand{font-size:15px}.mark{width:28px;height:28px}.btn.sm{min-height:38px;padding:0 13px;font-size:14px}.cta .btn{flex:1 1 auto}.week{padding:14px 12px}.tt{grid-template-columns:30px repeat(5,minmax(0,1fr));column-gap:4px}.tt-times span{right:3px;font-size:9.5px}.tt-col{height:294px}.ev{padding:4px 3px 4px 5px;border-left-width:2px;border-radius:6px;font-size:9.5px}.ev b{font-size:10px;white-space:normal}.ev.short span{display:none}.howto,.feat,.prompt{padding:22px 20px}.week-sum div+div{padding-left:10px}.week-sum dt{font-size:11.5px}.week-sum dd{font-size:15.5px}.ask{font-size:14px}}
@media (prefers-reduced-motion:reduce){html{scroll-behavior:auto}*{transition:none!important}}`;

/** The <head> tags every page shares. */
function headTags(fullTitle: string, css: string, extra = ''): string {
  return `<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light dark">
<meta name="theme-color" content="#f3f5f2" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#0c1a14" media="(prefers-color-scheme: dark)">
<title>${escapeHtml(fullTitle)}</title>
<link rel="icon" href="/icon.svg" type="image/svg+xml">
<link rel="preload" href="${FONT_URL}" as="font" type="font/woff2" crossorigin>
<style>${css}</style>
<script src="/forms.js" defer></script>
${extra}`;
}

export interface PageOptions {
  /** Extra tags for <head>, e.g. a meta refresh. Must be trusted, escaped HTML. */
  head?: string;
  /** Wider panel for reading pages. */
  wide?: boolean;
}

/** A focused single-card page (sign-in steps and their results). */
export function page(title: string, body: string, opts: PageOptions = {}): string {
  const fullTitle = title === BRAND ? BRAND : `${title} · ${BRAND}`;
  return `<!doctype html>
<html lang="en">
<head>
${headTags(fullTitle, CSS, opts.head ?? '')}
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

interface SiteMeta {
  title: string;
  /** Path of this page, for its canonical and link-preview URLs. */
  path: string;
  description: string;
}

/** A page of the public website: sticky header, full-width sections, footer, link-preview tags. */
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
  const mail = `<a href="mailto:${SUPPORT_EMAIL}">${SUPPORT_EMAIL}</a>`;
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
${main}
</main>
<footer class="site-foot">
<div class="wrap">
<div class="foot-top">
<div><a class="brand" href="/">${MARK}<span>${BRAND}</span></a><p>Clash-free timetables for AUB and LAU students, in Claude and ChatGPT.</p></div>
<nav class="foot-nav" aria-label="Footer"><a href="/#setup">Set up</a><a href="/support">Support</a><a href="/privacy">Privacy</a><a href="/terms">Terms</a><a href="mailto:${SUPPORT_EMAIL}">Contact</a></nav>
</div>
<p class="legal">Planning aid only. It can't register you for courses. Timetables from <a href="https://resis.org" target="_blank" rel="noopener">Resis</a>, built by René Adaimi. Not an official AUB or LAU service. Questions or problems: ${mail}</p>
</div>
</footer>
</body>
</html>`;
}

/**
 * The example week on the home page: a real result from generate_schedules (AUB, Spring 2026-2027,
 * CMPS 202 + MATH 218 + ENGL 206, no class before 10:00), drawn as a week.
 */
const EXAMPLE = {
  term: 'Spring 2026-2027',
  constraint: 'No class before 10:00',
  option: 'Option 1 of 3',
  ask: 'Make me a Spring schedule with CMPS 202, MATH 218 and ENGL 206, no classes before 10',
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

function weekPreview(): string {
  const { from, to } = EXAMPLE;
  const span = to - from;
  const onDay = WEEKDAYS.map((_, d) =>
    EXAMPLE.classes.filter((c) => (c.days as readonly number[]).includes(d)).sort((a, b) => minutesOf(a.start) - minutesOf(b.start)),
  );
  const hours = Array.from({ length: span / 60 + 1 }, (_, i) => from / 60 + i);
  const times = hours.map((h, i) => `<span style="top:${percent(i / (hours.length - 1))}">${h}:00</span>`).join('');
  const columns = onDay
    .map((classes) => {
      const blocks = classes.map((c) => {
        const start = minutesOf(c.start);
        const length = minutesOf(c.end) - start;
        const short = length < 60 ? ' short' : '';
        return `<div class="ev ${c.tone}${short}" style="top:${percent((start - from) / span)};height:${percent(length / span)}"><b>${c.course}</b><span>${c.kind}</span></div>`;
      });
      return `<div class="tt-col">${blocks.join('')}</div>`;
    })
    .join('');
  const label = WEEKDAYS.map((day, d) =>
    onDay[d]!.length ? `${day}: ${onDay[d]!.map((c) => `${c.course} ${c.kind.toLowerCase()}, ${c.start} to ${c.end}`).join('; ')}` : `${day}: free`,
  ).join('. ');
  const daysOn = onDay.filter((c) => c.length).length;
  const free = WEEKDAYS.filter((_, d) => !onDay[d]!.length);
  const longestGap = Math.max(
    0,
    ...onDay.flatMap((classes) => classes.slice(1).map((c, i) => minutesOf(c.start) - minutesOf(classes[i]!.end))),
  );
  return `<figure class="preview">
<p class="ask"><span class="sr">Example request: </span>${keepCodes(EXAMPLE.ask)}</p>
<div class="card week">
<div class="week-head"><div><strong>${EXAMPLE.term}</strong><small>${EXAMPLE.constraint}</small></div><span class="pill">${EXAMPLE.option}</span></div>
<div class="tt" role="img" aria-label="Example week. ${label}.">
<span></span>${WEEKDAYS.map((d) => `<span class="tt-dn">${d.slice(0, 3)}</span>`).join('')}
<div class="tt-times">${times}</div>${columns}
</div>
<dl class="week-sum">
<div><dt>Days on campus</dt><dd>${daysOn}</dd></div>
<div><dt>Free days</dt><dd>${free.map((d) => d.slice(0, 3)).join(', ') || 'None'}</dd></div>
<div><dt>Longest gap</dt><dd>${longestGap ? duration(longestGap) : 'None'}</dd></div>
</dl>
</div>
<figcaption>An example result, drawn as a week. Sections from <a href="https://resis.org" target="_blank" rel="noopener">Resis</a>.</figcaption>
</figure>`;
}

const MAIL = `<a href="mailto:${SUPPORT_EMAIL}">${SUPPORT_EMAIL}</a>`;

/** Questions answered on the home page and the support page. Answers are trusted HTML. */
const FAQ: [question: string, answer: string][] = [
  ['Can it register me for courses?', "No. It's a planning aid. Register through AUBsis or your university's system, and check sections, times and seats there first."],
  ['Is it an official AUB or LAU service?', "No. It's an independent project. Timetables come from Resis, and AUB's catalogue is used with AUB's permission."],
  ['Does it work for LAU?', 'Yes for timetables: LAU sections, times and seats come from Resis too. Program requirements and electives cover AUB for now.'],
  [
    "It won't let me add the connector.",
    "In Claude, the free plan allows one custom connector, so remove another one first or use a paid plan. In ChatGPT, if you don't see <strong>Add custom MCP server</strong>, your plan doesn't allow custom servers: use Claude instead, where the free plan works.",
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
  const urlbar = (id: string) =>
    `<div class="urlbar"><code id="${id}">${url}</code><button type="button" class="copy" data-copy="${url}" aria-controls="${id}" hidden>Copy</button></div>`;
  const mail = `<a href="mailto:${SUPPORT_EMAIL}">${SUPPORT_EMAIL}</a>`;
  const fact = (name: IconName, title: string, text: string) =>
    `<li><span class="tile">${icon(name)}</span><div><strong>${title}</strong><small>${text}</small></div></li>`;
  const feature = (name: IconName, title: string, text: string) =>
    `<article class="feat"><span class="tile">${icon(name)}</span><h3>${title}</h3><p>${text}</p></article>`;
  const prompt = (topic: string, text: string) => `<div class="prompt"><span class="pill">${topic}</span><p>“${keepCodes(text)}”</p></div>`;
  return sitePage(
    config,
    { title: BRAND, path: '/', description: DESCRIPTION },
    `<section class="hero">
<div class="wrap hero-in">
<div>
<p class="eyebrow">For AUB and LAU students</p>
<h1>Plan a timetable that doesn’t clash</h1>
<p class="lead">A connector for Claude and ChatGPT. Tell it the courses you need and when you'd rather not have class, and it finds section combinations that fit. It also knows the AUB catalogue: electives for your major, prerequisites, and what a course covers.</p>
<div class="cta"><a class="btn" href="${claude}" ${external}>Add to Claude</a><a class="btn ghost" href="#chatgpt">Add to ChatGPT</a></div>
<div class="connector"><p class="label">Connector URL</p>${urlbar('connector-url')}</div>
</div>
${weekPreview()}
</div>
</section>
<section class="facts" aria-label="At a glance">
<div class="wrap"><ul>
${fact('tag', 'Free to use', "Works on Claude's free plan")}
${fact('lock', 'No passwords', 'Never asks for your AUBsis or Resis login')}
${fact('refresh', 'Updated daily', 'Sections, times and seats from Resis')}
${fact('book', 'AUB catalogue', 'Majors, electives and prerequisites')}
</ul></div>
</section>
<section class="sec" id="how">
<div class="wrap">
<div class="sec-head"><p class="eyebrow">What it does</p><h2>Work out your timetable in one chat</h2><p>Ask in plain words. It searches the timetable, checks for clashes and reads the catalogue for you.</p></div>
<div class="grid two">
${feature('calendar', 'Schedules that fit', 'Give it your courses and your limits: no class before 10, Fridays off, short gaps, open seats only. It returns combinations that don\'t clash, with fewer days on campus and shorter gaps first.')}
${feature('cap', 'Knows your program', 'Technical electives, focus areas, minors and General Education for AUB majors, with prerequisites and course descriptions.')}
${feature('shield', 'Checks your picks', 'Already have sections in mind? It checks them for clashes and builds the rest of the week around them.')}
${feature('bookmark', 'Saves for later', 'Sign in with your university email to save a schedule and pick it up again in a new chat.')}
</div>
</div>
</section>
<section class="sec alt" id="setup">
<div class="wrap">
<div class="sec-head"><p class="eyebrow">Set up</p><h2>Add it in a couple of minutes</h2><p>Use the button for your assistant, or copy the connector URL and add it by hand. You only do this once.</p></div>
<div class="setup-url"><p class="label">Connector URL</p>${urlbar('connector-url-setup')}</div>
<div class="grid two">
<article class="howto" id="claude">
<div class="howto-head"><h3>Claude</h3><span class="pill">The free plan works</span></div>
<a class="btn block" href="${claude}" ${external}>Open Claude with it filled in</a>
<ol class="steps" role="list">
<li>Click the button. Claude opens <strong>Add custom connector</strong> with the name and URL already filled in (sign in first if it asks).</li>
<li>If it asks about signing in, choose <strong>Sign in when needed</strong> (not "No sign-in").</li>
<li>Click <strong>Add</strong>, start a new chat, and ask away.</li>
</ol>
<p class="fine">By hand instead: in Claude, go to <strong>Customize → Connectors</strong>, click <strong>Add custom connector</strong>, and enter the name and the connector URL above.</p>
</article>
<article class="howto" id="chatgpt">
<div class="howto-head"><h3>ChatGPT</h3><span class="pill">Plans with custom connectors</span></div>
<a class="btn block" href="${CHATGPT_PLUGINS_URL}" ${external} data-copy-url="${url}" data-note="chatgpt-note">Copy the URL and open ChatGPT</a>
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
<div class="callout">${icon('lock')}<p><strong>Saving schedules.</strong> You don't need an account to plan. To save schedules, sign in with your university email and type the 6-digit code it sends you (check Junk if you don't see it). It never asks for your AUBsis or Resis password, and saved schedules are kept here, not in your Resis or AUBsis account.</p></div>
</div>
</section>
<section class="sec">
<div class="wrap">
<div class="sec-head"><p class="eyebrow">Try it</p><h2>Things to ask</h2><p>Plain words work. Here are a few to start with.</p></div>
<div class="grid three">
${prompt('Schedules', 'Make me a Spring schedule with CMPS 202, MATH 218 and ENGL 206, no classes before 10')}
${prompt('Electives', 'Which technical electives count for CCE, and which ones are offered this term?')}
${prompt('Prerequisites', 'What are the prerequisites for EECE 338?')}
</div>
</div>
</section>
<section class="sec alt" id="data">
<div class="wrap">
<div class="sec-head"><p class="eyebrow">Sources</p><h2>Where the data comes from</h2></div>
<div class="grid two">
${feature('calendar', 'Timetables from Resis', 'Class timetables (sections, times and seats) come from <a href="https://resis.org" target="_blank" rel="noopener">Resis</a>, built by René Adaimi, who shares its data with this planner. The planner checks Resis for updates every day.')}
${feature('book', 'Programs from the AUB catalogue', "Program requirements and course descriptions come from AUB's undergraduate catalogue and department websites, used with AUB's permission.")}
</div>
<div class="callout">${icon('alert')}<p>Always check sections, times and seats on your university's system before you register.</p></div>
</div>
</section>
<section class="sec faq" id="faq">
<div class="wrap faq-in">
<div class="sec-head"><p class="eyebrow">FAQ</p><h2>Questions</h2><p>Something else? Email ${mail}.</p></div>
<div>
${faqList()}
</div>
</div>
</section>`,
  );
}

export function privacyPage(config: Config): string {
  const mail = `<a href="mailto:${SUPPORT_EMAIL}">${SUPPORT_EMAIL}</a>`;
  return sitePage(
    config,
    { title: 'Privacy', path: '/privacy', description: `What ${BRAND} stores, what it doesn't, and how to delete your data.` },
    `<article class="doc">
<div class="wrap">
<p class="eyebrow">Last updated 9 November 2026</p>
<h1>Privacy</h1>
<p class="lead">${BRAND} helps AUB and LAU students plan conflict-free timetables in Claude and ChatGPT. It is an independent project, not an official AUB or LAU service. Questions, problems or privacy requests: ${mail}.</p>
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
<p>Ask the assistant to delete your data: the <code>delete_my_data</code> tool removes your account record, saved schedules and sign-ins at once. Or email ${mail}.</p>
<h2>Course information</h2>
<p>Class timetables come from <a href="https://resis.org" target="_blank" rel="noopener">Resis</a>, built by René Adaimi, who shares its data with this planner. Program and course descriptions come from AUB's catalogue and department websites, used with AUB's permission. Always check sections, times and seats on your university's system before you register.</p>
</div>
</article>`,
  );
}

export function supportPage(config: Config): string {
  return sitePage(
    config,
    { title: 'Support', path: '/support', description: `Help with ${BRAND}: setup, common questions and how to reach us.` },
    `<article class="doc">
<div class="wrap">
<p class="eyebrow">Support</p>
<h1>Get help</h1>
<p class="lead">Questions, problems or ideas: email ${MAIL}. If a section looks wrong or is missing, include the course, the term and what you expected to see.</p>
<h2>Setting it up</h2>
<p>Follow the steps on the <a href="/#setup">home page</a>. In Claude, the <strong>Add to Claude</strong> button opens the connector form with everything filled in. In ChatGPT, the button copies the connector URL for you to paste.</p>
<h2>Common questions</h2>
<div class="faq">
${faqList()}
</div>
<h2>Checking the information</h2>
<p>Timetables come from <a href="https://resis.org" target="_blank" rel="noopener">Resis</a> and are refreshed daily, and seats change quickly. Always check sections, times, seats and requirements on your university's system and with your advisor before you register.</p>
<h2>Your data</h2>
<p>The <a href="/privacy">privacy page</a> explains what we keep and how to delete it. The <a href="/terms">terms of use</a> explain how the planner may be used.</p>
</div>
</article>`,
  );
}

export function termsPage(config: Config): string {
  return sitePage(
    config,
    { title: 'Terms of use', path: '/terms', description: `The terms for using ${BRAND}.` },
    `<article class="doc">
<div class="wrap">
<p class="eyebrow">Last updated 9 November 2026</p>
<h1>Terms of use</h1>
<p class="lead">These terms cover the ${BRAND} website and connector ("the planner"). It is an independent project, not an official AUB or LAU service. By using it, you agree to these terms. Questions: ${MAIL}.</p>
<h2>What the planner is</h2>
<p>A free planning aid for AUB and LAU students. In Claude and ChatGPT, it searches class timetables, suggests schedules that don't clash, and answers questions about AUB's catalogue. It can't register you for courses, and it isn't connected to AUBsis, Banner or any university account.</p>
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
<p>The planner is free and provided as is. It may change, be unavailable at times or stop, and features may be added or removed. We try to keep it accurate and running, but we can't guarantee either.</p>
<h2>Liability</h2>
<p>To the extent the law allows, we aren't responsible for losses that come from using the planner or relying on its information, such as a missed registration, a full section or a course that doesn't count toward your degree.</p>
<h2>Changes to these terms</h2>
<p>We may update these terms. The date at the top shows the current version, and using the planner after a change means you accept it.</p>
</div>
</article>`,
  );
}
