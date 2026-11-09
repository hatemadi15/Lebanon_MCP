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

/**
 * The public website. Its look borrows from the green-bar printouts registrars once printed class
 * schedules on (sprocket holes, monospaced type, pale green bands), marked up the way students do
 * before registration: highlighter, a sticky note, pen notes.
 */
const SITE_FONTS = {
  serif: '/fonts/young-serif-latin-400.woff2',
  sans: '/fonts/ibm-plex-sans-latin-400.woff2',
};
const SITE_CSS = `@font-face{font-family:"Young Serif";font-style:normal;font-weight:400;font-display:swap;src:url(${SITE_FONTS.serif}) format("woff2")}
@font-face{font-family:"IBM Plex Sans";font-style:normal;font-weight:400;font-display:swap;src:url(${SITE_FONTS.sans}) format("woff2")}
@font-face{font-family:"IBM Plex Sans";font-style:normal;font-weight:600;font-display:swap;src:url(/fonts/ibm-plex-sans-latin-600.woff2) format("woff2")}
@font-face{font-family:"IBM Plex Mono";font-style:normal;font-weight:400;font-display:swap;src:url(/fonts/ibm-plex-mono-latin-400.woff2) format("woff2")}
@font-face{font-family:"IBM Plex Mono";font-style:normal;font-weight:500;font-display:swap;src:url(/fonts/ibm-plex-mono-latin-500.woff2) format("woff2")}
@font-face{font-family:"Caveat";font-style:normal;font-weight:600;font-display:swap;src:url(/fonts/caveat-latin-600.woff2) format("woff2")}
@font-face{font-family:"IBM Plex Sans Arabic";font-style:normal;font-weight:400;font-display:swap;src:url(/fonts/ibm-plex-sans-arabic-400.woff2) format("woff2");unicode-range:U+0600-06FF,U+0750-077F,U+08A0-08FF,U+200C-200E,U+FB50-FDFF,U+FE70-FEFC}
:root{--paper:#f3efe6;--sheet:#fffdf7;--bar:#e1ede3;--ink:#1c1b17;--ink-2:#55514a;--rule:#d5cdbd;--line:#1c1b17;--cedar:#0f6b45;--on-cedar:#fff;--press:#1c1b17;--hl-y:#ffe169;--hl-p:#ffc2d9;--hl-b:#bfd6ff;--blend:multiply;--pen:#2747a8;--red:#b8392a;--note:#ffec8f;--tape:rgba(255,255,255,.6);--lift:rgba(28,27,23,.42);
--serif:"Young Serif",Georgia,"Times New Roman",serif;--sans:"IBM Plex Sans","IBM Plex Sans Arabic",ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;--mono:"IBM Plex Mono",ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;--hand:"Caveat","Segoe Print","Bradley Hand",cursive}
@media (prefers-color-scheme:dark){:root{--paper:#11120e;--sheet:#1a1c17;--bar:#1f2b22;--ink:#ede8dc;--ink-2:#aca594;--rule:#393b31;--line:#ede8dc;--cedar:#4cc98c;--on-cedar:#0c140f;--press:#000;--hl-y:rgba(255,214,64,.3);--hl-p:rgba(255,128,178,.3);--hl-b:rgba(120,165,255,.32);--blend:normal;--pen:#9fb7ff;--red:#ff8f78;--note:#4d4520;--tape:rgba(255,255,255,.14);--lift:rgba(0,0,0,.6)}}
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%;scroll-behavior:smooth}
body{margin:0;background:var(--paper);color:var(--ink);font:17px/1.6 var(--sans);-webkit-font-smoothing:antialiased}
[id]{scroll-margin-top:88px}
[hidden]{display:none!important}
a{color:inherit;text-decoration-thickness:1px;text-underline-offset:3px}
a:hover{color:var(--cedar)}
p{margin:0 0 16px}
strong{font-weight:600}
code{font-family:var(--mono);font-size:.88em}
h1,h2,h3{margin:0;font-weight:400;text-wrap:balance}
h1,h2{font-family:var(--serif);letter-spacing:-.012em}
h1{margin:0 0 26px;font-size:clamp(42px,4.6vw,60px);line-height:1.04}
h2{margin:0;font-size:clamp(32px,4.2vw,52px);line-height:1.04}
h3{font-size:19px;font-weight:600;line-height:1.3}
p,li,small,dd{text-wrap:pretty}
:focus-visible{outline:3px solid var(--cedar);outline-offset:3px}
.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
.wrap{width:100%;max-width:1180px;margin:0 auto;padding:0 clamp(18px,4vw,36px)}
.skip{position:absolute;left:16px;top:-60px;z-index:20;padding:10px 16px;border:2px solid var(--line);background:var(--sheet);color:var(--ink);font-weight:600;text-decoration:none}
.skip:focus{top:12px}
.top{position:sticky;top:0;z-index:10;background:var(--paper);border-bottom:1.5px solid var(--line)}
.top-in{display:flex;align-items:center;height:68px}
.brand{display:inline-flex;align-items:center;gap:12px;color:var(--ink);font-family:var(--serif);font-size:20px;letter-spacing:-.01em;text-decoration:none}
.brand:hover{color:var(--ink)}
.mark{width:32px;height:32px;flex:none}
.nav{display:flex;gap:4px;margin-left:auto}
.nav a{padding:8px 10px;color:var(--ink-2);font:500 12.5px/1 var(--mono);letter-spacing:.08em;text-transform:uppercase;text-decoration:none}
.nav a:hover{color:var(--ink);text-decoration:underline;text-underline-offset:6px}
.top .btn{margin-left:16px}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:10px;min-height:52px;padding:0 24px;border:2px solid var(--line);border-radius:12px;background:var(--cedar);color:var(--on-cedar);font:600 16.5px/1 var(--sans);text-decoration:none;white-space:nowrap;cursor:pointer;box-shadow:4px 4px 0 var(--press);transition:transform .12s ease,box-shadow .12s ease}
.btn:hover{color:var(--on-cedar);transform:translate(-1px,-1px);box-shadow:5px 5px 0 var(--press)}
.btn:active{transform:translate(3px,3px);box-shadow:1px 1px 0 var(--press)}
.btn.ghost,.btn.ghost:hover{background:var(--sheet);color:var(--ink)}
.btn.sm{min-height:40px;padding:0 16px;border-radius:10px;font-size:14.5px;box-shadow:3px 3px 0 var(--press)}
.btn.block{display:flex;width:100%}
.kicker,.eyebrow{display:flex;align-items:center;gap:12px;margin:0 0 18px;color:var(--ink-2);font:500 12.5px/1.3 var(--mono);letter-spacing:.12em;text-transform:uppercase}
.kicker b{font-weight:500;color:var(--cedar)}
.label{margin:0 0 8px;color:var(--ink-2);font:500 12px/1.3 var(--mono);letter-spacing:.1em;text-transform:uppercase}
mark{padding:0 .05em;color:inherit;background:linear-gradient(97deg,transparent .08em,var(--hl-y) .08em,var(--hl-y) calc(100% - .06em),transparent calc(100% - .06em)) 0 86%/100% 44% no-repeat;-webkit-box-decoration-break:clone;box-decoration-break:clone}
.hero{padding:clamp(40px,6vw,80px) 0 clamp(64px,8vw,104px)}
.hero-in{display:grid;gap:clamp(56px,7vw,80px);align-items:center}
.lead{max-width:33em;margin:0 0 32px;color:var(--ink-2);font-size:clamp(17px,1.5vw,19.5px);line-height:1.6}
.cta{display:flex;flex-wrap:wrap;gap:16px;margin:0 0 36px}
.connector{max-width:560px}
.ticket{display:flex;align-items:center;gap:10px;padding:7px 7px 7px 16px;border:1.5px dashed var(--ink-2);border-radius:12px;background:var(--sheet)}
.ticket code{flex:1;min-width:0;padding:6px 0;color:var(--ink);font:500 14px/1.4 var(--mono);overflow-wrap:anywhere}
.copy{flex:none;min-height:38px;margin:0;padding:0 14px;border:1.5px solid var(--line);border-radius:8px;background:var(--paper);color:var(--ink);font:500 12.5px/1 var(--mono);letter-spacing:.08em;text-transform:uppercase;cursor:pointer;box-shadow:2px 2px 0 var(--press)}
.copy:hover{background:var(--hl-y)}
.preview{position:relative;min-width:0;margin:0;padding-top:92px}
.note{position:absolute;z-index:2;top:0;left:-6px;max-width:250px;margin:0;padding:14px 18px 16px;background:var(--note);color:var(--ink);font:600 21px/1.15 var(--hand);transform:rotate(-3.5deg);box-shadow:0 12px 20px -14px var(--lift)}
.note::before{content:"";position:absolute;top:-11px;left:50%;width:78px;height:24px;margin-left:-39px;background:var(--tape);transform:rotate(3deg)}
.sheet{position:relative;padding:22px 36px 20px;background:var(--sheet);border-radius:2px;box-shadow:0 1px 0 var(--rule),0 26px 50px -30px var(--lift);transform:rotate(1deg)}
.sheet::before,.sheet::after{content:"";position:absolute;top:10px;bottom:10px;width:14px;background:radial-gradient(circle,var(--paper) 0 4.5px,transparent 5px) 0 0/14px 24px repeat-y}
.sheet::before{left:10px}
.sheet::after{right:10px}
.sheet-in{position:relative;padding:0 12px;border-inline:1px dashed var(--rule)}
.sheet-head{display:flex;justify-content:space-between;gap:12px;padding:0 0 8px;border-bottom:3px double var(--ink);font:500 12px/1.3 var(--mono);letter-spacing:.08em;text-transform:uppercase}
.sheet-meta{display:flex;flex-wrap:wrap;align-items:center;gap:4px 18px;padding:9px 0 14px;color:var(--ink-2);font:400 11px/1.3 var(--mono);letter-spacing:.06em;text-transform:uppercase}
.sheet-meta .ok{display:inline-flex;align-items:center;gap:4px}
.tick{width:22px;height:16px;fill:none;stroke:var(--pen);stroke-width:2.4;stroke-linecap:round;stroke-linejoin:round}
.tt{position:relative;display:grid;grid-template-columns:38px repeat(5,minmax(0,1fr))}
.tt::before{content:"";position:absolute;top:26px;right:0;bottom:0;left:0;background:repeating-linear-gradient(to bottom,var(--bar) 0 calc(100% / 7),transparent calc(100% / 7) calc(200% / 7))}
.tt-dn{height:26px;color:var(--ink-2);font:500 11px/26px var(--mono);letter-spacing:.08em;text-align:center;text-transform:uppercase}
.tt-times{position:relative;height:308px}
.tt-times span{position:absolute;left:0;color:var(--ink-2);font:400 10.5px/1 var(--mono);transform:translateY(-50%)}
.tt-times span:first-child{transform:none}
.tt-col{position:relative;height:308px;border-left:1px dotted var(--rule)}
.tt-col:last-child{border-right:1px dotted var(--rule)}
.ev{position:absolute;left:3px;right:3px;padding:6px 4px 5px 5px;overflow:hidden;border-radius:3px 7px 4px 8px/6px 3px 7px 4px;background:var(--hl);mix-blend-mode:var(--blend);color:var(--ink);font:500 11px/1.2 var(--mono);transform:rotate(var(--r,0deg))}
.ev b{display:block;font-weight:500;white-space:nowrap}
.ev span{display:block;margin-top:2px;font-size:10px;letter-spacing:.06em;opacity:.75}
.ev.short{padding-block:3px}
.ev.a{--hl:var(--hl-y)}
.ev.b{--hl:var(--hl-p)}
.ev.c{--hl:var(--hl-b)}
.free{position:absolute;top:46%;left:50%;color:var(--pen);font:600 23px/1 var(--hand);white-space:nowrap;transform:translate(-50%,-50%) rotate(-14deg)}
.week-sum{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));margin:14px 0 0;padding:10px 0 0;border-top:3px double var(--ink)}
.week-sum div{padding:0 12px}
.week-sum div:first-child{padding-left:0}
.week-sum div+div{border-left:1px dashed var(--rule)}
.week-sum dt{color:var(--ink-2);font:400 10.5px/1.3 var(--mono);letter-spacing:.08em;text-transform:uppercase}
.week-sum dd{margin:3px 0 0;font:500 17px/1.2 var(--mono)}
.preview figcaption{margin:20px 4px 0;color:var(--ink-2);font-size:13.5px}
.facts{border-block:1.5px solid var(--line)}
.facts ul{display:grid;margin:0;padding:0;list-style:none}
.facts li{padding:20px 0;border-top:1px dashed var(--rule)}
.facts li:first-child{border-top:0}
.facts b{display:block;font:500 12.5px/1.3 var(--mono);letter-spacing:.1em;text-transform:uppercase}
.facts span{display:block;margin-top:4px;color:var(--ink-2);font-size:15px}
.sec{padding:clamp(72px,9vw,120px) 0}
.sec.sheeted{background:var(--sheet);border-block:1.5px solid var(--line)}
.sec-head{display:grid;gap:14px 48px;align-items:end;margin:0 0 clamp(32px,4vw,48px);padding:0 0 26px;border-bottom:1.5px solid var(--line)}
.sec-head>p{max-width:30em;margin:0;color:var(--ink-2);font-size:18px}
.index{display:grid;gap:0 56px;margin:0;padding:0;list-style:none}
.index li{display:grid;grid-template-columns:52px minmax(0,1fr);gap:12px;padding:28px 0;border-bottom:1px solid var(--rule)}
.index .n{color:var(--cedar);font:500 14px/1.6 var(--mono)}
.index h3{margin:0 0 6px}
.index p{margin:0;color:var(--ink-2)}
.tool{display:inline-block;margin-top:12px;padding:3px 8px;border:1px solid var(--rule);border-radius:6px;background:var(--sheet);color:var(--ink-2);font:400 12.5px/1.4 var(--mono)}
.connector.wide{max-width:640px;margin:0 0 32px}
.forms{display:grid;gap:28px}
.form{padding:26px 26px 22px;border:1.5px solid var(--line);border-radius:14px;background:var(--paper)}
.form-head{display:flex;flex-wrap:wrap;align-items:baseline;justify-content:space-between;gap:6px 12px;margin:0 0 18px}
.form-head h3{font-family:var(--serif);font-size:30px;font-weight:400;letter-spacing:-.01em}
.form-head span{color:var(--ink-2);font:500 11.5px/1.3 var(--mono);letter-spacing:.08em;text-transform:uppercase}
.steps{display:grid;gap:12px;margin:22px 0 0;padding:0;list-style:none;counter-reset:step}
.steps li{position:relative;padding:1px 0 0 42px;color:var(--ink-2);counter-increment:step}
.steps li::before{content:counter(step);position:absolute;top:0;left:0;display:grid;place-items:center;width:27px;height:27px;border:1.5px solid var(--line);border-radius:5px;background:var(--sheet);color:var(--ink);font:500 12.5px/1 var(--mono)}
.steps strong{color:var(--ink)}
.fine{margin:18px 0 0;color:var(--ink-2);font-size:14px}
.copied{margin:12px 0 0;color:var(--cedar);font:500 13px/1.4 var(--mono)}
.copied:empty{display:none}
.memo{position:relative;max-width:820px;margin:40px 0 0;padding:22px 24px 22px;background:var(--note);color:var(--ink);transform:rotate(-.4deg);box-shadow:0 14px 22px -18px var(--lift)}
.memo::before{content:"";position:absolute;top:-11px;left:36px;width:78px;height:24px;background:var(--tape);transform:rotate(-4deg)}
.memo b{display:block;margin:0 0 4px;font:600 26px/1.1 var(--hand)}
.memo p{margin:0}
.asks{display:grid;gap:26px}
.ask{padding:22px 22px 26px;border:1.5px solid var(--line);border-radius:4px;background:var(--sheet);box-shadow:6px 6px 0 var(--hl)}
.ask:nth-child(1){--hl:var(--hl-y)}
.ask:nth-child(2){--hl:var(--hl-p)}
.ask:nth-child(3){--hl:var(--hl-b)}
.ask .q{margin:12px 0 0;font-family:var(--serif);font-size:23px;line-height:1.22}
.cols{display:grid;gap:28px 56px}
.cols p:last-child{margin:0}
.cols a{color:var(--ink)}
.warn{margin:40px 0 0;padding:4px 0 4px 18px;border-left:3px solid var(--red);font-weight:600}
.faq-in{display:grid;gap:28px}
.side h2{margin:0 0 14px}
.side p{color:var(--ink-2)}
.faq details{border-bottom:1px solid var(--rule)}
.faq details:first-child{border-top:1.5px solid var(--line)}
.faq summary{display:flex;align-items:center;justify-content:space-between;gap:16px;padding:20px 0;font-size:18px;font-weight:600;cursor:pointer;list-style:none}
.faq summary::-webkit-details-marker{display:none}
.faq summary::after{content:"+";display:grid;flex:none;place-items:center;width:27px;height:27px;border:1.5px solid var(--line);border-radius:5px;font:500 16px/1 var(--mono)}
.faq details[open] summary::after{content:"\\2013"}
.faq details p{max-width:40em;margin:-4px 0 22px;color:var(--ink-2)}
.doc{padding:clamp(48px,7vw,88px) 0 clamp(72px,9vw,120px)}
.doc .wrap{max-width:800px}
.doc h1{font-size:clamp(40px,5.4vw,62px)}
.doc h2{margin:48px 0 12px;font-size:clamp(24px,2.6vw,30px)}
.doc p,.doc li{color:var(--ink-2)}
.doc a{color:var(--ink)}
.doc ul{margin:0 0 16px;padding-left:22px}
.doc li{margin:0 0 8px;padding-left:4px}
.doc li::marker{color:var(--cedar)}
.doc .faq{margin-top:20px}
.summary{margin:32px 0 0;padding:14px 0 6px;border:1.5px solid var(--line);border-radius:4px;background:var(--sheet)}
.summary .label{margin:0 22px 8px}
.summary ul{margin:0;padding:0;list-style:none}
.summary li{margin:0;padding:10px 22px;color:var(--ink)}
.summary li:nth-child(odd){background:var(--bar)}
.site-foot{position:relative;padding:64px 0 40px;background:var(--sheet);border-top:1.5px solid var(--line)}
.site-foot::before{content:"";position:absolute;top:12px;right:0;left:0;height:12px;background:radial-gradient(circle,var(--paper) 0 4.5px,transparent 5px) 6px 0/24px 12px repeat-x}
.site-foot::after{content:"";position:absolute;top:34px;right:0;left:0;border-top:1px dashed var(--rule)}
.foot-top{display:flex;flex-wrap:wrap;justify-content:space-between;gap:28px;margin:0 0 32px}
.foot-top p{max-width:30em;margin:12px 0 0;color:var(--ink-2);font-size:15px}
.foot-top .ar{width:fit-content;margin-top:6px;font-size:16px}
.foot-nav{display:flex;flex-wrap:wrap;align-items:flex-start;gap:10px 26px}
.foot-nav a{font:500 12.5px/1.6 var(--mono);letter-spacing:.08em;text-transform:uppercase;text-decoration:none}
.legal{margin:0;padding:22px 0 0;border-top:1px solid var(--rule);color:var(--ink-2);font-size:13.5px}
.colophon{margin:10px 0 0;color:var(--ink-2);font:400 11.5px/1.5 var(--mono);letter-spacing:.04em}
@media (min-width:600px){.facts ul{grid-template-columns:repeat(2,minmax(0,1fr));column-gap:40px}.facts li:nth-child(2){border-top:0}}
@media (min-width:880px){.forms{grid-template-columns:repeat(2,minmax(0,1fr))}.asks{grid-template-columns:repeat(3,minmax(0,1fr))}.cols{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media (min-width:900px){.sec-head{grid-template-columns:minmax(0,1.15fr) minmax(0,.85fr)}.index{grid-template-columns:repeat(2,minmax(0,1fr))}.faq-in{grid-template-columns:minmax(0,.8fr) minmax(0,1.2fr);gap:72px}}
@media (min-width:1000px){.hero-in{grid-template-columns:minmax(0,1.04fr) minmax(0,1fr)}.facts ul{grid-template-columns:repeat(4,minmax(0,1fr))}.facts li{padding:22px 0 22px 24px;border-top:0;border-left:1px dashed var(--rule)}.facts li:first-child{padding-left:0;border-left:0}}
@media (max-width:820px){.nav{display:none}.top .btn{margin-left:auto}}
@media (max-width:560px){.top-in{height:62px}.brand{gap:10px;font-size:17px}.mark{width:28px;height:28px}.btn.sm{min-height:38px;padding:0 13px;font-size:14px}.cta .btn{flex:1 1 auto}.preview{padding-top:0}.note{position:relative;top:auto;left:auto;display:inline-block;margin:0 0 -10px 10px;font-size:19px}.sheet{padding:16px 28px;transform:rotate(.6deg)}.sheet::before,.sheet::after{top:6px;bottom:6px;width:10px;background-size:10px 20px;background-image:radial-gradient(circle,var(--paper) 0 3.4px,transparent 3.9px)}.sheet::before{left:7px}.sheet::after{right:7px}.sheet-in{padding:0 6px}.sheet-head{font-size:10.5px}.sheet-meta{gap:2px 12px;font-size:10px}.tt{grid-template-columns:30px repeat(5,minmax(0,1fr))}.tt-times,.tt-col{height:280px}.tt-times span{font-size:9.5px}.ev{left:2px;right:2px;padding:4px 3px;font-size:9.5px}.ev b{font-size:10px;white-space:normal}.ev.short span{display:none}.free{font-size:18px}.week-sum div{padding:0 8px}.week-sum dd{font-size:14.5px}.form{padding:22px 18px 18px}.memo{padding:20px 18px}.ask .q{font-size:21px}}
@media (prefers-reduced-motion:reduce){html{scroll-behavior:auto}*{transition:none!important}}`;

/** The <head> tags every page shares. */
function headTags(fullTitle: string, css: string, extra = '', preload: string[] = [FONT_URL]): string {
  return `<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light dark">
<meta name="theme-color" content="#f3f5f2" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#0c1a14" media="(prefers-color-scheme: dark)">
<title>${escapeHtml(fullTitle)}</title>
<link rel="icon" href="/icon.svg" type="image/svg+xml">
${preload.map((href) => `<link rel="preload" href="${href}" as="font" type="font/woff2" crossorigin>`).join('\n')}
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
${headTags(fullTitle, SITE_CSS, preview, [SITE_FONTS.serif, SITE_FONTS.sans])}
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
<div><a class="brand" href="/">${MARK}<span>${BRAND}</span></a><p>Clash-free timetables for AUB and LAU students, in Claude and ChatGPT.</p><p class="ar" lang="ar" dir="rtl">خطّط جدولك الدراسي بلا تضارب</p></div>
<nav class="foot-nav" aria-label="Footer"><a href="/#setup">Set up</a><a href="/support">Support</a><a href="/privacy">Privacy</a><a href="/terms">Terms</a><a href="mailto:${SUPPORT_EMAIL}">Contact</a></nav>
</div>
<p class="legal">Planning aid only. It can't register you for courses. Timetables from <a href="https://resis.org" target="_blank" rel="noopener">Resis</a>, built by René Adaimi. Not an official AUB or LAU service. Questions or problems: ${mail}</p>
<p class="colophon">Set in Young Serif, IBM Plex Sans and IBM Plex Mono, with notes in Caveat. Styled after the green-bar printouts class schedules used to come on.</p>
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
  /** The sticky note on the printout: the same request, as a student would jot it down. */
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
/** A hand-drawn check mark (pen ink). */
const TICK = '<svg class="tick" viewBox="0 0 22 16" aria-hidden="true" focusable="false"><path d="M2 9.5c2 1.4 3.6 3 4.8 4.6C9.6 9.2 13.7 4.8 20 1.8"/></svg>';

function weekPreview(): string {
  const { from, to } = EXAMPLE;
  const span = to - from;
  const onDay = WEEKDAYS.map((_, d) =>
    EXAMPLE.classes.filter((c) => (c.days as readonly number[]).includes(d)).sort((a, b) => minutesOf(a.start) - minutesOf(b.start)),
  );
  const hours = Array.from({ length: span / 60 + 1 }, (_, i) => from / 60 + i);
  const times = hours.map((h, i) => `<span style="top:${percent(i / (hours.length - 1))}">${h}:00</span>`).join('');
  // Highlighter strokes are never quite straight: tilt each block a little, the same way every time.
  const tilts = ['-0.6deg', '0.4deg', '-0.3deg', '0.7deg', '-0.5deg', '0.3deg'];
  let stroke = 0;
  const columns = onDay
    .map((classes) => {
      if (!classes.length) return '<div class="tt-col"><span class="free" aria-hidden="true">free!</span></div>';
      const blocks = classes.map((c) => {
        const start = minutesOf(c.start);
        const length = minutesOf(c.end) - start;
        const short = length < 60 ? ' short' : '';
        const tilt = tilts[stroke++ % tilts.length];
        return `<div class="ev ${c.tone}${short}" style="top:${percent((start - from) / span)};height:${percent(length / span)};--r:${tilt}"><b>${c.course}</b><span>${KIND_SHORT[c.kind] ?? c.kind}</span></div>`;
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
<div><dt>Free days</dt><dd>${free.map((d) => d.slice(0, 3)).join(', ') || 'None'}</dd></div>
<div><dt>Longest gap</dt><dd>${longestGap ? duration(longestGap) : 'None'}</dd></div>
</dl>
</div></div>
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
  const ticket = (id: string) =>
    `<div class="ticket"><code id="${id}">${url}</code><button type="button" class="copy" data-copy="${url}" aria-controls="${id}" hidden>Copy</button></div>`;
  const fact = (title: string, text: string) => `<li><b>${title}</b><span>${text}</span></li>`;
  const item = (n: string, title: string, text: string, tool: string) =>
    `<li><span class="n">${n}</span><div><h3>${title}</h3><p>${text}</p><code class="tool">${tool}</code></div></li>`;
  const ask = (topic: string, text: string) => `<div class="ask"><p class="label">${topic}</p><p class="q">“${keepCodes(text)}”</p></div>`;
  const head = (n: string, kicker: string, title: string, sub: string) =>
    `<div class="sec-head"><div><p class="kicker"><b>${n}</b>${kicker}</p><h2>${title}</h2></div>${sub ? `<p>${sub}</p>` : ''}</div>`;
  return sitePage(
    config,
    { title: BRAND, path: '/', description: DESCRIPTION },
    `<section class="hero">
<div class="wrap hero-in">
<div>
<p class="kicker">For AUB and LAU students</p>
<h1>Plan a timetable that <mark>doesn’t clash</mark></h1>
<p class="lead">A connector for Claude and ChatGPT. Tell it the courses you need and when you'd rather not have class, and it finds section combinations that fit. It also knows the AUB catalogue: electives for your major, prerequisites, and what a course covers.</p>
<div class="cta"><a class="btn" href="${claude}" ${external}>Add to Claude</a><a class="btn ghost" href="#chatgpt">Add to ChatGPT</a></div>
<div class="connector"><p class="label">Connector URL</p>${ticket('connector-url')}</div>
</div>
${weekPreview()}
</div>
</section>
<section class="facts" aria-label="At a glance">
<div class="wrap"><ul>
${fact('Free', "Works on Claude's free plan")}
${fact('No passwords', 'Never asks for your AUBsis or Resis login')}
${fact('Updated daily', 'Sections, times and seats from Resis')}
${fact('AUB catalogue', 'Majors, electives and prerequisites')}
</ul></div>
</section>
<section class="sec" id="how">
<div class="wrap">
${head('01', 'What it does', 'Work out your timetable in one chat', 'Ask in plain words. It searches the timetable, checks for clashes and reads the catalogue for you.')}
<ol class="index" role="list">
${item('01', 'Schedules that fit', "Give it your courses and your limits: no class before 10, Fridays off, short gaps, open seats only. It returns combinations that don't clash, with fewer days on campus and shorter gaps first.", 'generate_schedules')}
${item('02', 'Knows your program', 'Technical electives, focus areas, minors and General Education for AUB majors, with prerequisites and course descriptions.', 'get_program_requirements')}
${item('03', 'Checks your picks', 'Already have sections in mind? It checks them for clashes and builds the rest of the week around them.', 'check_conflicts')}
${item('04', 'Saves for later', 'Sign in with your university email to save a schedule and pick it up again in a new chat.', 'save_schedule')}
</ol>
</div>
</section>
<section class="sec sheeted" id="setup">
<div class="wrap">
${head('02', 'Set up', 'Add it in a couple of minutes', 'Use the button for your assistant, or copy the connector URL and add it by hand. You only do this once.')}
<div class="connector wide"><p class="label">Connector URL</p>${ticket('connector-url-setup')}</div>
<div class="forms">
<article class="form" id="claude">
<div class="form-head"><h3>Claude</h3><span>The free plan works</span></div>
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
<div class="memo"><b>Saving schedules</b><p>You don't need an account to plan. To save schedules, sign in with your university email and type the 6-digit code it sends you (check Junk if you don't see it). It never asks for your AUBsis or Resis password, and saved schedules are kept here, not in your Resis or AUBsis account.</p></div>
</div>
</section>
<section class="sec">
<div class="wrap">
${head('03', 'Try it', 'Things to ask', 'Plain words work. Here are a few to start with.')}
<div class="asks">
${ask('Schedules', 'Make me a Spring schedule with CMPS 202, MATH 218 and ENGL 206, no classes before 10')}
${ask('Electives', 'Which technical electives count for CCE, and which ones are offered this term?')}
${ask('Prerequisites', 'What are the prerequisites for EECE 338?')}
</div>
</div>
</section>
<section class="sec sheeted" id="data">
<div class="wrap">
${head('04', 'Sources', 'Where the data comes from', '')}
<div class="cols">
<div><p class="label">Timetables</p><p>Class timetables (sections, times and seats) come from <a href="https://resis.org" target="_blank" rel="noopener">Resis</a>, built by René Adaimi, who shares its data with this planner. The planner checks Resis for updates every day.</p></div>
<div><p class="label">Programs and courses</p><p>Program requirements and course descriptions come from AUB's undergraduate catalogue and department websites, used with AUB's permission.</p></div>
</div>
<p class="warn">Always check sections, times and seats on your university's system before you register.</p>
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
