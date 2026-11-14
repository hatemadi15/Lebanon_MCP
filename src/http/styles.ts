/**
 * Stylesheets for the HTML pages. Everything is inline (the Content Security Policy allows no
 * external styles) and built from one idea: a student's desk during registration. The timetable
 * is a green-bar printout, the kind registrars printed class schedules on, marked up with
 * highlighters and pen; around it are taped scraps, a cutting mat, sticky notes and an index card.
 */

/** Self-hosted fonts (all OFL; licences sit next to them in public/fonts). */
export const FONTS = {
  serif: '/fonts/young-serif-latin-400.woff2',
  sans: '/fonts/ibm-plex-sans-latin-400.woff2',
  sansBold: '/fonts/ibm-plex-sans-latin-600.woff2',
  mono: '/fonts/ibm-plex-mono-latin-400.woff2',
  monoMedium: '/fonts/ibm-plex-mono-latin-500.woff2',
  hand: '/fonts/caveat-latin-600.woff2',
} as const;

/** Fonts, colour tokens (light and dark) and resets shared by every page. */
const BASE_CSS = `@font-face{font-family:"Young Serif";font-style:normal;font-weight:400;font-display:swap;src:url(${FONTS.serif}) format("woff2")}
@font-face{font-family:"IBM Plex Sans";font-style:normal;font-weight:400;font-display:swap;src:url(${FONTS.sans}) format("woff2")}
@font-face{font-family:"IBM Plex Sans";font-style:normal;font-weight:600;font-display:swap;src:url(${FONTS.sansBold}) format("woff2")}
@font-face{font-family:"IBM Plex Mono";font-style:normal;font-weight:400;font-display:swap;src:url(${FONTS.mono}) format("woff2")}
@font-face{font-family:"IBM Plex Mono";font-style:normal;font-weight:500;font-display:swap;src:url(${FONTS.monoMedium}) format("woff2")}
@font-face{font-family:"Caveat";font-style:normal;font-weight:600;font-display:swap;src:url(${FONTS.hand}) format("woff2")}
:root{--paper:#f1ebdd;--paper-2:#e6decb;--sheet:#fffdf6;--sheet-2:#f6f1e4;--bar:#dfecdf;--ink:#1b1a16;--ink-2:#56524a;--rule:#d7ceba;--line:#1b1a16;
--cedar:#0f6b45;--on-cedar:#fff;--press:#1b1a16;--focus:#0f6b45;
--hl-y:#ffe169;--hl-p:#ffc0d8;--hl-b:#bdd5ff;--band:rgba(150,110,0,.075);--blend:multiply;--pen:#2443a6;--red:#bf3a2b;--err:#a52c1f;--err-bg:#fbe6e1;
--note:#ffe98d;--note-2:#f7dc6c;--note-p:#ffcadd;--note-p2:#f6b6cd;--note-b:#cbdcff;--note-b2:#b5cbf7;--tape:rgba(255,255,255,.55);--lift:rgba(46,36,12,.4);
--mat:#1a523d;--mat-2:#123c2d;--mat-l1:rgba(255,255,255,.07);--mat-l2:rgba(255,255,255,.16);--mat-ink:#f5f0e3;--mat-ink-2:#bad3c6;--mat-accent:#8fe3b8;
--card-rule:rgba(52,104,200,.24);--card-red:rgba(200,58,48,.6);--metal:#8e959c;
--grain:url(/marks/grain.svg);
--holes:radial-gradient(circle,var(--paper) 0 3.9px,var(--paper-2) 4.3px 4.7px,transparent 5.1px);
--holes-s:radial-gradient(circle,var(--paper) 0 2.8px,var(--paper-2) 3.1px 3.4px,transparent 3.8px);
--serif:"Young Serif",Georgia,"Times New Roman",serif;--sans:"IBM Plex Sans",ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;--mono:"IBM Plex Mono",ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;--hand:"Caveat","Segoe Print","Bradley Hand",cursive}
@media (prefers-color-scheme:dark){:root{--paper:#10110d;--paper-2:#070806;--sheet:#1c1e18;--sheet-2:#171913;--bar:#202d23;--ink:#ece7da;--ink-2:#aaa392;--rule:#3a3c31;--line:#ece7da;
--cedar:#4cc98c;--on-cedar:#0b130e;--press:#000;--focus:#6fdba6;
--hl-y:rgba(255,214,64,.3);--hl-p:rgba(255,128,178,.3);--hl-b:rgba(120,165,255,.32);--band:rgba(255,255,255,.05);--blend:normal;--pen:#a3b9ff;--red:#ff8f78;--err:#ff9a86;--err-bg:#331a15;
--note:#4f4620;--note-2:#453d1b;--note-p:#4c2a37;--note-p2:#41232e;--note-b:#27365a;--note-b2:#202d4c;--tape:rgba(255,255,255,.13);--lift:rgba(0,0,0,.75);
--mat:#102e22;--mat-2:#0a2018;--mat-l1:rgba(255,255,255,.045);--mat-l2:rgba(255,255,255,.1);--mat-ink:#ece7da;--mat-ink-2:#9fb9ab;--mat-accent:#6fdba6;
--card-rule:rgba(140,170,255,.17);--card-red:rgba(255,130,110,.45);--metal:#7d848b;
--grain:url(/marks/grain-dark.svg)}}
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%}
body{margin:0;background:var(--grain),var(--paper);color:var(--ink);font:17px/1.6 var(--sans);-webkit-font-smoothing:antialiased}
[hidden]{display:none!important}
:focus-visible{outline:3px solid var(--focus);outline-offset:3px}
.mark{flex:none}`;

/** The sign-in pages: one slip of printout paper with the form on it. */
export const CARD_CSS = `${BASE_CSS}
.shell{min-height:100vh;min-height:100dvh;display:flex;flex-direction:column;align-items:center;padding:clamp(28px,8vh,88px) 16px 28px}
.brand{display:flex;align-items:center;gap:12px;margin:0 0 28px;color:var(--ink);font:20px/1 var(--serif);letter-spacing:-.01em;text-decoration:none}
.mark{width:32px;height:32px}
.panel{position:relative;width:100%;max-width:456px;padding:52px 34px 32px;border-radius:2px;background:var(--holes) 0 9px/24px 14px space no-repeat,var(--grain),linear-gradient(150deg,var(--sheet) 55%,var(--sheet-2));box-shadow:0 1px 0 var(--rule),0 2px 4px -1px var(--lift),0 34px 60px -36px var(--lift)}
.panel::before{content:"";position:absolute;top:32px;right:0;left:0;border-top:1px dashed var(--rule)}
.panel.wide{max-width:600px}
.foot{max-width:456px;margin:24px 0 0;color:var(--ink-2);font-size:13px;line-height:1.55;text-align:center}
.foot a{color:inherit;text-underline-offset:3px}
h1{margin:0 0 12px;font:400 31px/1.08 var(--serif);letter-spacing:-.015em;text-wrap:balance}
h2{margin:28px 0 8px;font:600 17px/1.3 var(--sans)}
p{margin:0 0 16px;color:var(--ink-2);font-size:16px;line-height:1.55}
strong{color:var(--ink);font-weight:600}
a{color:var(--ink);text-underline-offset:3px}
ol,ul{margin:0 0 16px;padding-left:20px;color:var(--ink-2)}
li{margin:0 0 6px}
hr{margin:26px 0;border:0;border-top:1px dashed var(--rule)}
.eyebrow{margin:0 0 14px;color:var(--ink-2);font:500 12px/1.3 var(--mono);letter-spacing:.12em;text-transform:uppercase}
.request{margin:22px 0 26px;padding:14px 16px 15px;border-radius:3px;background:var(--bar)}
.request p{margin:0 0 9px;color:var(--ink)}
.request ul{display:grid;gap:7px;margin:0;padding:0;list-style:none;color:var(--ink);font-size:14.5px;line-height:1.45}
.request li{display:flex;gap:9px;margin:0}
.request .yes .icon{color:var(--cedar)}
.request .no .icon{color:var(--ink-2)}
.icon{width:18px;height:18px;flex:none;margin-top:1px;fill:none;stroke:currentColor;stroke-width:2.1;stroke-linecap:round;stroke-linejoin:round}
label{display:block;margin:0 0 8px;color:var(--ink-2);font:500 12px/1.3 var(--mono);letter-spacing:.1em;text-transform:uppercase}
input{display:block;width:100%;height:54px;padding:0 15px;border:1.5px solid var(--line);border-radius:10px;background:var(--sheet);color:var(--ink);font:400 17px var(--sans);transition:box-shadow .12s}
input::placeholder{color:var(--ink-2);opacity:.6}
input:focus{outline:none;box-shadow:3px 3px 0 var(--hl-y),0 0 0 1.5px var(--line)}
input.code{height:66px;padding:0 0 0 .42em;font:500 31px var(--mono);letter-spacing:.42em;text-align:center;font-variant-numeric:tabular-nums}
button,.button{display:flex;align-items:center;justify-content:center;width:calc(100% - 4px);min-height:54px;margin:20px 0 4px;padding:0 22px;border:2px solid var(--line);border-radius:12px;background:var(--cedar);color:var(--on-cedar);font:600 17px/1 var(--sans);text-decoration:none;cursor:pointer;box-shadow:4px 4px 0 var(--press);transition:transform .12s ease,box-shadow .12s ease}
button:hover,.button:hover{transform:translate(-1px,-1px);box-shadow:5px 5px 0 var(--press)}
button:active,.button:active{transform:translate(3px,3px);box-shadow:1px 1px 0 var(--press)}
button[aria-disabled=true]{cursor:progress;opacity:.75}
.hint{margin:14px 0 0;font-size:13.5px}
.note,.alert{display:flex;gap:10px;font-size:14.5px;line-height:1.45}
.note{margin:24px 0 0;padding:13px 15px 14px;background:linear-gradient(174deg,var(--note) 60%,var(--note-2));color:var(--ink);transform:rotate(-.6deg);box-shadow:0 1px 1px rgba(0,0,0,.06),0 12px 16px -12px var(--lift)}
.note strong{font-weight:600}
.alert{margin:0 0 18px;padding:11px 14px;border-left:3px solid var(--err);background:var(--err-bg);color:var(--err);font-weight:600}
.status{display:grid;place-items:center;width:58px;height:58px;margin:0 0 22px;border:2px solid var(--line);border-radius:14px;background:var(--hl-y);color:var(--ink);box-shadow:3px 3px 0 var(--press)}
.status .icon{width:28px;height:28px;margin:0;stroke-width:2.2}
.status.bad{border-color:var(--err);background:var(--err-bg);color:var(--err);box-shadow:3px 3px 0 var(--err)}
code{font-family:var(--mono);font-size:.88em;overflow-wrap:anywhere}
@media (prefers-color-scheme:dark){.status{background:#5a4f1c}}
@media (max-width:480px){.shell{padding:24px 14px 20px}.panel{padding:48px 22px 26px}h1{font-size:28px}}
@media (prefers-reduced-motion:reduce){*{transition:none!important}}`;

/** The public website (home, privacy, terms, support). */
export const SITE_CSS = `${BASE_CSS}
html{scroll-behavior:smooth}
[id]{scroll-margin-top:92px}
a{color:inherit;text-decoration-thickness:1px;text-underline-offset:3px}
a:hover{color:var(--cedar)}
p{margin:0 0 16px}
strong{font-weight:600}
code{font-family:var(--mono);font-size:.88em}
h1,h2,h3{margin:0;font-weight:400;text-wrap:balance}
h1,h2{font-family:var(--serif)}
h1{margin:0 0 28px;font-size:clamp(42px,11.6vw,72px);line-height:.98;letter-spacing:-.022em}
h1 span{display:block}
h2{font-size:clamp(34px,4.5vw,58px);line-height:1.02;letter-spacing:-.018em}
p,li,small,dd{text-wrap:pretty}
.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
.wrap{width:100%;max-width:1240px;margin:0 auto;padding:0 clamp(18px,4vw,36px)}
.skip{position:absolute;left:16px;top:-60px;z-index:40;padding:10px 16px;border:2px solid var(--line);background:var(--sheet);color:var(--ink);font-weight:600;text-decoration:none}
.skip:focus{top:12px}
.top{position:sticky;top:0;z-index:30;background:var(--grain),var(--paper);border-bottom:1.5px solid var(--line)}
.top-in{display:flex;align-items:center;height:70px}
.brand{display:inline-flex;align-items:center;gap:12px;color:var(--ink);font:20px/1 var(--serif);letter-spacing:-.01em;text-decoration:none}
.brand:hover{color:var(--ink)}
.mark{width:32px;height:32px}
.nav{display:flex;gap:6px;margin-left:auto}
.nav a{padding:8px 10px;color:var(--ink-2);font:500 12.5px/1 var(--mono);letter-spacing:.08em;text-transform:uppercase;text-decoration:none}
.nav a:hover{color:var(--ink);text-decoration:underline;text-underline-offset:6px}
.top .btn{margin-left:18px}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:10px;min-height:54px;padding:0 26px;border:2px solid var(--line);border-radius:12px;background:var(--cedar);color:var(--on-cedar);font:600 17px/1 var(--sans);text-decoration:none;white-space:nowrap;cursor:pointer;box-shadow:4px 4px 0 var(--press);transition:transform .12s ease,box-shadow .12s ease}
.btn:hover{color:var(--on-cedar);transform:translate(-1px,-1px);box-shadow:5px 5px 0 var(--press)}
.btn:active{transform:translate(3px,3px);box-shadow:1px 1px 0 var(--press)}
.btn.ghost,.btn.ghost:hover{background:var(--sheet);color:var(--ink)}
.btn.sm{min-height:40px;padding:0 16px;border-radius:10px;font-size:14.5px;box-shadow:3px 3px 0 var(--press)}
.btn.block{display:flex;width:100%;padding-block:12px;line-height:1.25;text-align:center;white-space:normal}
.kicker{display:flex;align-items:center;gap:12px;margin:0 0 20px;color:var(--ink-2);font:500 12.5px/1.3 var(--mono);letter-spacing:.12em;text-transform:uppercase}
.kicker b{font-weight:500;color:var(--cedar)}
.label{margin:0 0 8px;color:var(--ink-2);font:500 12px/1.3 var(--mono);letter-spacing:.1em;text-transform:uppercase}
.hand{font:600 20px/1 var(--hand);color:var(--pen);white-space:nowrap}
.tick{width:22px;height:16px;flex:none;fill:none;stroke:var(--pen);stroke-width:2.4;stroke-linecap:round;stroke-linejoin:round}
.hero{padding:clamp(36px,5.5vw,84px) 0 clamp(64px,8vw,116px)}
.hero-in{display:grid;grid-template-columns:minmax(0,1fr);gap:clamp(60px,7vw,76px);align-items:center}
mark{position:relative;z-index:0;display:inline-block;margin:0 -.1em;padding:0 .1em;color:inherit;background:none;white-space:nowrap}
mark::before{content:"";position:absolute;z-index:-1;inset:.17em 0 .07em;background:url(/marks/swipe.svg) 0 0/100% 100% no-repeat;animation:swipe .7s cubic-bezier(.3,.6,.2,1) .3s both}
@media (prefers-color-scheme:dark){mark::before{background-image:url(/marks/swipe-dark.svg)}.marker{opacity:.86}}
@keyframes swipe{from{clip-path:inset(0 100% 0 0)}to{clip-path:inset(0)}}
@keyframes ink{from{clip-path:inset(0 100% 0 0)}to{clip-path:inset(-3px)}}
@keyframes draw{from{stroke-dashoffset:40}to{stroke-dashoffset:0}}
.lead{max-width:31em;margin:0 0 34px;color:var(--ink-2);font-size:clamp(17.5px,1.45vw,20px);line-height:1.6}
.cta{display:flex;flex-wrap:wrap;gap:16px;margin:0 0 38px}
.connector{max-width:560px}
.ticket{display:flex;align-items:center;gap:10px;padding:7px 7px 7px 16px;border:1.5px dashed var(--ink-2);border-radius:12px;background:var(--sheet);color:var(--ink)}
.ticket code{flex:1;min-width:0;padding:6px 0;font:500 14px/1.4 var(--mono);overflow-wrap:anywhere}
.copy{flex:none;min-height:38px;margin:0;padding:0 14px;border:1.5px solid var(--line);border-radius:8px;background:var(--paper);color:var(--ink);font:500 12.5px/1 var(--mono);letter-spacing:.08em;text-transform:uppercase;cursor:pointer;box-shadow:2px 2px 0 var(--press);transition:background .12s}
.copy:hover{background:var(--hl-y)}
.preview{position:relative;min-width:0;margin:0;padding-top:88px}
.note{position:absolute;z-index:3;top:0;left:-8px;max-width:264px;margin:0;padding:15px 18px 17px;background:linear-gradient(172deg,var(--note) 58%,var(--note-2));color:var(--ink);font:600 21.5px/1.16 var(--hand);transform:rotate(-3.5deg);box-shadow:0 1px 1px rgba(0,0,0,.06),0 16px 22px -14px var(--lift)}
.note::before{content:"";position:absolute;top:-11px;left:50%;width:80px;height:24px;margin-left:-40px;background:var(--tape);box-shadow:0 1px 0 rgba(0,0,0,.05);transform:rotate(3deg)}
.sheet{position:relative;padding:24px 38px 0;border-radius:2px;background:var(--holes) 10px 0/14px 24px no-repeat space,var(--holes) calc(100% - 10px) 0/14px 24px no-repeat space,var(--grain),linear-gradient(150deg,var(--sheet) 50%,var(--sheet-2));box-shadow:0 1px 0 var(--rule),0 2px 4px -1px var(--lift),0 36px 64px -36px var(--lift);transform:rotate(1deg)}
.sheet-in{position:relative;padding:0 12px;border-inline:1px dashed var(--rule)}
.sheet-head{display:flex;justify-content:space-between;gap:12px;padding:0 0 8px;border-bottom:3px double var(--ink);font:500 12px/1.3 var(--mono);letter-spacing:.08em;text-transform:uppercase}
.sheet-meta{display:flex;flex-wrap:wrap;align-items:center;gap:4px 18px;padding:9px 0 14px;color:var(--ink-2);font:400 11px/1.3 var(--mono);letter-spacing:.06em;text-transform:uppercase}
.sheet-meta .ok{display:inline-flex;align-items:center;gap:4px}
.sheet-meta .tick path{stroke-dasharray:40;animation:draw .45s ease-out 1.75s both}
.tt{position:relative;display:grid;grid-template-columns:38px repeat(5,minmax(0,1fr))}
.tt::before{content:"";position:absolute;top:26px;right:0;bottom:0;left:0;background:repeating-linear-gradient(to bottom,var(--bar) 0 calc(100% / 7),transparent calc(100% / 7) calc(200% / 7))}
.tt-dn{height:26px;color:var(--ink-2);font:500 11px/26px var(--mono);letter-spacing:.08em;text-align:center;text-transform:uppercase}
.tt-times{position:relative;height:308px}
.tt-times span{position:absolute;left:0;color:var(--ink-2);font:400 10.5px/1 var(--mono);transform:translateY(-50%)}
.tt-times span:first-child{transform:none}
.tt-col{position:relative;height:308px;border-left:1px dotted var(--rule)}
.tt-col:last-child{border-right:1px dotted var(--rule)}
.ev{position:absolute;left:3px;right:3px;padding:6px 4px 5px 5px;overflow:hidden;border-radius:3px 7px 4px 8px/6px 3px 7px 4px;background:repeating-linear-gradient(transparent 0 8px,var(--band) 11px,transparent 14px),var(--hl);mix-blend-mode:var(--blend);color:var(--ink);font:500 11px/1.2 var(--mono);transform:rotate(var(--r,0deg));animation:ink .42s cubic-bezier(.3,.6,.2,1) both;animation-delay:calc(.65s + var(--i,0) * .11s)}
.ev b{display:block;font-weight:500;white-space:nowrap}
.ev span{display:block;margin-top:2px;font-size:10px;letter-spacing:.06em;opacity:.75}
.ev.short{padding-block:3px}
.ev.a{--hl:var(--hl-y)}
.ev.b{--hl:var(--hl-p)}
.ev.c{--hl:var(--hl-b)}
.week-sum{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));margin:14px 0 0;padding:10px 0 0;border-top:3px double var(--ink)}
.week-sum div{padding:0 12px}
.week-sum div:first-child{padding-left:0}
.week-sum div+div{border-left:1px dashed var(--rule)}
.week-sum dt{color:var(--ink-2);font:400 10.5px/1.3 var(--mono);letter-spacing:.08em;text-transform:uppercase}
.week-sum dd{margin:3px 0 0;font:500 17px/1.2 var(--mono)}
.sheet-foot{display:flex;justify-content:space-between;gap:12px;margin:16px -12px 0;padding:9px 12px 10px;border-top:1.5px dashed var(--rule);color:var(--ink-2);font:400 10px/1.3 var(--mono);letter-spacing:.1em;text-transform:uppercase}
.marker{display:none}
.preview figcaption{margin:22px 4px 0;color:var(--ink-2);font-size:13.5px;text-align:right}
.facts{border-block:1.5px solid var(--line)}
.facts ul{display:grid;margin:0;padding:0;list-style:none}
.facts li{display:flex;gap:10px;padding:20px 0;border-top:1px dashed var(--rule)}
.facts li:first-child{border-top:0}
.facts .tick{margin-top:1px}
.facts b{display:block;font:500 12.5px/1.3 var(--mono);letter-spacing:.1em;text-transform:uppercase}
.facts span{display:block;margin-top:4px;color:var(--ink-2);font-size:15px}
.sec{padding:clamp(64px,8vw,108px) 0}
.sec-head{display:grid;gap:14px 48px;align-items:end;margin:0 0 clamp(20px,3vw,36px);padding:0 0 28px;border-bottom:1.5px solid var(--line)}
.sec-head>p{max-width:30em;margin:0;color:var(--ink-2);font-size:18px}
.feats{margin:0;padding:0;list-style:none}
.feat{display:grid;grid-template-columns:44px minmax(0,1fr);gap:22px 12px;padding:36px 0;border-bottom:1px solid var(--rule)}
.feat .n{padding-top:10px;color:var(--cedar);font:500 14px/1.4 var(--mono)}
.feat h3{margin:0 0 10px;font:400 clamp(26px,2.6vw,33px)/1.1 var(--serif);letter-spacing:-.014em}
.feat p{max-width:31em;margin:0;color:var(--ink-2)}
.tool{display:inline-block;margin-top:16px;padding:3px 9px;border:1px solid var(--rule);border-radius:6px;background:var(--sheet);color:var(--ink-2);font:400 12.5px/1.5 var(--mono)}
.scrap{position:relative;grid-column:2;width:100%;max-width:344px;margin:10px 0 6px;padding:16px 18px 18px;background:var(--grain),linear-gradient(150deg,var(--sheet) 55%,var(--sheet-2));color:var(--ink);font:400 10.5px/1.5 var(--mono);box-shadow:0 1px 0 var(--rule),0 2px 3px -1px var(--lift),0 24px 34px -24px var(--lift);transform:rotate(var(--tilt,-1.2deg));transition:transform .25s cubic-bezier(.2,.7,.2,1)}
.scrap::before{content:"";position:absolute;top:-11px;left:50%;width:78px;height:23px;margin-left:-39px;background:var(--tape);box-shadow:0 1px 0 rgba(0,0,0,.05);transform:rotate(var(--tape-tilt,2.5deg))}
.feat:nth-child(even) .scrap{--tilt:1.1deg;--tape-tilt:-3deg}
.feat:hover .scrap{transform:rotate(0)}
.scrap i{font-style:normal}
.scrap .hand{position:absolute}
.days{display:grid;margin:0 0 5px;color:var(--ink-2);font-weight:500;letter-spacing:.08em;text-align:center;text-transform:uppercase}
.mw .days{grid-template-columns:repeat(5,1fr)}
.mw-g{position:relative;height:135px;background:repeating-linear-gradient(to bottom,var(--bar) 0 calc(100% / 9),transparent calc(100% / 9) calc(200% / 9))}
.mw-g b,.cl-g b{position:absolute;border-radius:3px 6px 4px 7px/5px 3px 6px 4px;mix-blend-mode:var(--blend)}
.mw-g b{width:calc(20% - 6px);margin-left:3px}
.hy{background:var(--hl-y)}
.hp{background:var(--hl-p)}
.hb{background:var(--hl-b)}
.hatch{position:absolute;top:0;right:0;left:0;height:22.2%;background:repeating-linear-gradient(-58deg,transparent 0 5.5px,var(--pen) 5.5px 6.6px);opacity:.5}
.mw{padding-bottom:40px}
.mw .hand{right:16px;bottom:10px;transform:rotate(-3deg)}
.ct p{display:grid;grid-template-columns:64px minmax(0,1fr) 12px;gap:8px;margin:0;padding:4px 5px;border-bottom:1px dashed var(--rule);white-space:nowrap}
.ct p.ct-h{display:block;margin:0 0 2px;padding:0 0 6px;border-bottom:3px double var(--ink);font-weight:500;letter-spacing:.08em;text-transform:uppercase}
.ct p.on{border-radius:3px 7px 4px 8px/6px 3px 7px 4px;border-color:transparent;background:var(--hl-p);mix-blend-mode:var(--blend)}
.ct{padding-bottom:44px}
.ct .hand{right:16px;bottom:11px;transform:rotate(-4deg)}
.arrow{position:absolute;right:128px;bottom:17px;width:30px;height:27px;fill:none;stroke:var(--pen);stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
.cl .days{grid-template-columns:repeat(2,1fr);margin-left:36px}
.cl-g{position:relative;height:112px;margin-left:36px;background:repeating-linear-gradient(to bottom,var(--bar) 0 25%,transparent 25% 50%)}
.cl-g b{top:25%;width:27%;height:31.3%;padding:4px 5px;font:500 9.5px/1.15 var(--mono);white-space:nowrap}
.cl-g b.hp{display:flex;align-items:flex-end;justify-content:flex-end}
.cl-t{position:absolute;left:-36px;color:var(--ink-2);font-size:9.5px;line-height:1;transform:translateY(-50%)}
.ring{position:absolute;top:12%;width:50%;height:60%;overflow:visible;fill:none;stroke:var(--red);stroke-width:2.2;stroke-linecap:round}
.cl .hand{right:16px;bottom:10px;color:var(--red);transform:rotate(-6deg)}
.cl-f{margin:9px 0 0;color:var(--ink-2);letter-spacing:.04em}
.scrap.card{padding:44px 20px 14px;background:linear-gradient(var(--card-red),var(--card-red)) 0 36px/100% 1.5px no-repeat,repeating-linear-gradient(transparent 0 21px,var(--card-rule) 21px 22px) 0 42px/100% 100% no-repeat,var(--grain),var(--sheet);font-size:11px;line-height:22px}
.scrap.card::before{display:none}
.sv p{margin:0;letter-spacing:.04em}
.sv .sv-t{top:9px;left:20px;color:var(--ink);font-size:25px}
.sv .sv-n{right:18px;bottom:10px;transform:rotate(-5deg)}
.sv{padding-bottom:22px}
.clip{position:absolute;top:-20px;right:40px;width:24px;height:60px;fill:none;stroke:var(--metal);stroke-width:2.6;stroke-linecap:round;filter:drop-shadow(0 2px 1px rgba(0,0,0,.28));transform:rotate(7deg)}
.mat{position:relative;margin:0 clamp(8px,2vw,28px);padding:clamp(60px,7.5vw,108px) 0 clamp(72px,8.5vw,120px);border-radius:clamp(14px,2vw,26px);background:linear-gradient(var(--mat-l2) 1px,transparent 1px) 12px 12px/120px 120px,linear-gradient(90deg,var(--mat-l2) 1px,transparent 1px) 12px 12px/120px 120px,linear-gradient(var(--mat-l1) 1px,transparent 1px) 12px 12px/24px 24px,linear-gradient(90deg,var(--mat-l1) 1px,transparent 1px) 12px 12px/24px 24px,url(/marks/grain-dark.svg),linear-gradient(160deg,var(--mat),var(--mat-2));color:var(--mat-ink);box-shadow:inset 0 0 0 1.5px rgba(0,0,0,.4),0 2px 0 rgba(0,0,0,.18),0 40px 60px -40px var(--lift);--focus:#ffe169}
.mat::before{content:"";position:absolute;inset:12px;border:1px solid var(--mat-l2);border-radius:clamp(7px,1.3vw,16px);pointer-events:none}
.mat .wrap{position:relative}
.mat .kicker,.mat .label,.mat .sec-head>p{color:var(--mat-ink-2)}
.mat .kicker b{color:var(--mat-accent)}
.mat .sec-head{border-color:rgba(255,255,255,.3)}
.connector.wide{max-width:640px;margin:0 0 40px}
.forms{display:grid;grid-template-columns:minmax(0,1fr);gap:34px;align-items:start}
.form{position:relative;padding:28px 28px 24px;border-radius:2px;background:var(--grain),linear-gradient(150deg,var(--sheet) 55%,var(--sheet-2));color:var(--ink);box-shadow:0 1px 0 rgba(0,0,0,.3),0 30px 44px -28px rgba(0,0,0,.6);transform:rotate(var(--tilt,-.5deg))}
.form+.form{--tilt:.45deg}
.form-head{display:flex;flex-wrap:wrap;align-items:baseline;justify-content:space-between;gap:6px 12px;margin:0 0 20px;padding:0 0 14px;border-bottom:3px double var(--ink)}
.form-head h3{font:400 33px/1 var(--serif);letter-spacing:-.014em}
.form-head span{color:var(--ink-2);font:500 11.5px/1.3 var(--mono);letter-spacing:.08em;text-transform:uppercase}
.steps{display:grid;gap:12px;margin:24px 0 0;padding:0;list-style:none;counter-reset:step}
.steps li{position:relative;padding:1px 0 0 42px;color:var(--ink-2);counter-increment:step}
.steps li::before{content:counter(step);position:absolute;top:0;left:0;display:grid;place-items:center;width:27px;height:27px;border:1.5px solid var(--line);border-radius:5px;background:var(--sheet);color:var(--ink);font:500 12.5px/1 var(--mono)}
.steps strong{color:var(--ink)}
.fine{margin:20px 0 0;padding:14px 0 0;border-top:1px dashed var(--rule);color:var(--ink-2);font-size:14px}
.copied{margin:12px 0 0;color:var(--cedar);font:500 13px/1.4 var(--mono)}
.copied:empty{display:none}
.icard{position:relative;max-width:800px;margin:58px 0 0 auto;padding:52px 30px 22px;border-radius:2px;background:linear-gradient(var(--card-red),var(--card-red)) 0 43px/100% 1.5px no-repeat,repeating-linear-gradient(transparent 0 27px,var(--card-rule) 27px 28px) 0 50px/100% 100% no-repeat,var(--grain),var(--sheet);color:var(--ink);font-size:16.5px;line-height:28px;box-shadow:0 1px 0 rgba(0,0,0,.3),0 30px 44px -28px rgba(0,0,0,.6);transform:rotate(-.7deg)}
.icard h3{position:absolute;top:11px;left:30px;font:600 28px/1 var(--hand)}
.icard p{margin:0}
.icard .clip{top:-24px;right:52px;width:26px;height:66px;transform:rotate(6deg)}
.notes{display:grid;grid-template-columns:minmax(0,1fr);gap:38px 30px;padding:10px 0 0}
.sticky{position:relative;display:flex;flex-direction:column;gap:14px;min-height:232px;padding:26px 24px 30px;background:linear-gradient(rgba(0,0,0,.05),transparent 28px),linear-gradient(174deg,var(--n) 60%,var(--n2));color:var(--ink);box-shadow:0 1px 1px rgba(0,0,0,.07),0 22px 28px -20px var(--lift);transform:rotate(var(--tilt));transition:transform .25s cubic-bezier(.2,.7,.2,1)}
.sticky:hover{transform:rotate(0) translateY(-5px)}
.sticky .label{margin:0;color:inherit;opacity:.72}
.sticky .q{margin:0;font:600 clamp(25px,2.3vw,30px)/1.14 var(--hand)}
.sticky.y{--n:var(--note);--n2:var(--note-2);--tilt:-2.2deg}
.sticky.p{--n:var(--note-p);--n2:var(--note-p2);--tilt:1.6deg}
.sticky.b{--n:var(--note-b);--n2:var(--note-b2);--tilt:-1deg}
.src{display:grid;gap:36px 56px}
.src .label{margin:0 0 12px}
.src h3{margin:0 0 10px;font:400 clamp(26px,2.6vw,33px)/1.1 var(--serif);letter-spacing:-.014em}
.src p{margin:0;color:var(--ink-2)}
.src a{color:var(--ink)}
.verify{display:flex;flex-direction:column;align-items:flex-start;gap:20px}
.stamp{width:min(100%,290px);margin-left:-6px;overflow:visible;color:var(--red);mix-blend-mode:var(--blend);transform:rotate(-5deg)}
.stamp text{font:600 25px var(--sans);letter-spacing:.13em}
.src .verify p{color:var(--ink);font-weight:600}
.faq-in{display:grid;gap:30px}
.side h2{margin:0 0 16px}
.side p{color:var(--ink-2)}
.faq details{border-bottom:1px solid var(--rule)}
.faq details:first-child{border-top:1.5px solid var(--line)}
.faq summary{display:flex;align-items:center;justify-content:space-between;gap:18px;padding:22px 0;font:400 clamp(20px,1.9vw,23px)/1.25 var(--serif);cursor:pointer;list-style:none}
.faq summary::-webkit-details-marker{display:none}
.faq summary::after{content:"+";display:grid;flex:none;place-items:center;width:28px;height:28px;border:1.5px solid var(--line);border-radius:6px;font:500 16px/1 var(--mono);transition:background .15s}
.faq summary:hover::after,.faq details[open] summary::after{background:var(--hl-y)}
.faq details[open] summary::after{content:"\\2013"}
.faq details p{max-width:40em;margin:-4px 0 24px;color:var(--ink-2)}
.faq details a{color:var(--ink)}
.doc{padding:clamp(32px,5vw,72px) 0 clamp(72px,9vw,120px)}
.page{position:relative;max-width:880px;margin:0 auto;padding:40px clamp(52px,9vw,104px) 60px;border-radius:2px;background:var(--holes) 12px 0/14px 24px no-repeat space,var(--holes) calc(100% - 12px) 0/14px 24px no-repeat space,var(--grain),var(--sheet);box-shadow:0 1px 0 var(--rule),0 2px 4px -1px var(--lift),0 44px 70px -44px var(--lift)}
.page::before,.page::after{content:"";position:absolute;top:0;bottom:0;border-left:1px dashed var(--rule)}
.page::before{left:38px}
.page::after{right:38px}
.page .sheet-head{margin:0 0 clamp(30px,4vw,44px);color:var(--ink-2)}
.doc h1{margin:0 0 22px;font-size:clamp(40px,5.6vw,64px);line-height:1}
.doc h2{margin:48px 0 12px;font-size:clamp(24px,2.7vw,31px);line-height:1.15;letter-spacing:-.012em}
.doc p,.doc li{color:var(--ink-2)}
.doc .lead{max-width:none;margin:0 0 8px}
.doc a{color:var(--ink)}
.doc ul{margin:0 0 16px;padding-left:22px}
.doc li{margin:0 0 8px;padding-left:4px}
.doc li::marker{color:var(--cedar)}
.doc .faq{margin-top:18px}
.doc .faq summary{font-size:20px}
.summary{margin:30px 0 0;padding:14px 0 6px;border:1.5px solid var(--line);border-radius:4px}
.summary .label{margin:0 22px 8px}
.summary ul{margin:0;padding:0;list-style:none}
.summary li{margin:0;padding:10px 22px;color:var(--ink)}
.summary li:nth-child(odd){background:var(--bar)}
.site-foot{position:relative;padding:86px 0 40px;background:var(--holes) 0 12px/24px 14px space no-repeat,var(--grain),var(--sheet);border-top:1.5px solid var(--line)}
.site-foot::after{content:"";position:absolute;top:36px;right:0;left:0;border-top:1px dashed var(--rule)}
.eor{margin:0 0 52px;color:var(--ink-2);font:500 11.5px/1 var(--mono);letter-spacing:.34em;text-align:center;text-transform:uppercase}
.foot-top{display:flex;flex-wrap:wrap;justify-content:space-between;gap:28px;margin:0 0 34px}
.foot-top p{max-width:30em;margin:14px 0 0;color:var(--ink-2);font-size:15px}
.foot-nav{display:flex;flex-wrap:wrap;align-items:flex-start;gap:10px 26px}
.foot-nav a{font:500 12.5px/1.6 var(--mono);letter-spacing:.08em;text-transform:uppercase;text-decoration:none}
.foot-nav a:hover{text-decoration:underline;text-underline-offset:5px}
.legal{margin:0;padding:22px 0 0;border-top:1px solid var(--rule);color:var(--ink-2);font-size:13.5px}
.colophon{margin:10px 0 0;color:var(--ink-2);font:400 11.5px/1.5 var(--mono);letter-spacing:.04em}
@media (min-width:600px){.facts ul{grid-template-columns:repeat(2,minmax(0,1fr));column-gap:40px}.facts li:nth-child(2){border-top:0}}
@media (min-width:880px){.forms{grid-template-columns:repeat(2,minmax(0,1fr))}.notes{grid-template-columns:repeat(3,minmax(0,1fr))}.sticky.p{margin-top:18px}}
@media (min-width:900px){.sec-head{grid-template-columns:minmax(0,1.15fr) minmax(0,.85fr)}.faq-in{grid-template-columns:minmax(0,.8fr) minmax(0,1.2fr);gap:72px}.feat{grid-template-columns:64px minmax(0,1fr) 344px;column-gap:44px;align-items:center;padding:46px 0}.feat .n{align-self:start}.scrap{grid-column:3;margin:0}}
@media (min-width:980px){.src{grid-template-columns:minmax(0,1fr) minmax(0,1fr) 290px}}
@media (min-width:1040px){.facts ul{grid-template-columns:repeat(4,minmax(0,1fr));column-gap:0}.facts li{padding:22px 0 22px 26px;border-top:0;border-left:1px dashed var(--rule)}.facts li:first-child{padding-left:0;border-left:0}}
@media (min-width:1100px){.hero-in{grid-template-columns:minmax(0,1.03fr) minmax(0,1fr)}h1{font-size:clamp(58px,5.3vw,76px)}.doc h1{font-size:64px}.marker{position:absolute;z-index:4;bottom:-44px;left:-104px;display:block;width:230px;overflow:visible;filter:drop-shadow(0 12px 9px var(--lift));transform:rotate(-31deg)}}
@media (max-width:820px){.nav{display:none}.top .btn{margin-left:auto}}
@media (max-width:560px){.top-in{height:62px}.brand{gap:10px;font-size:17px}.mark{width:28px;height:28px}.btn.sm{min-height:38px;padding:0 13px;font-size:14px}.cta{gap:12px}.cta .btn{flex:1 1 0;padding:0 10px;font-size:16px}.preview{padding-top:0}.note{position:relative;top:auto;left:auto;display:inline-block;margin:0 0 -10px 10px;font-size:19.5px}.sheet{padding:18px 26px 0;background:var(--holes-s) 6px 0/10px 20px no-repeat space,var(--holes-s) calc(100% - 6px) 0/10px 20px no-repeat space,var(--grain),var(--sheet);transform:rotate(.6deg)}.sheet-in{padding:0 6px}.sheet-head{font-size:10.5px}.sheet-meta{gap:2px 12px;font-size:10px}.sheet-foot{margin-inline:-6px;padding-inline:6px;font-size:9px}.tt{grid-template-columns:30px repeat(5,minmax(0,1fr))}.tt-times,.tt-col{height:280px}.tt-times span{font-size:9.5px}.ev{left:2px;right:2px;padding:4px 3px;font-size:9.5px}.ev b{font-size:10px;white-space:normal}.ev.short span{display:none}.week-sum div{padding:0 8px}.week-sum dd{font-size:14.5px}.form{padding:24px 20px 20px}.form-head h3{font-size:29px}.icard{padding-inline:22px;font-size:15.5px}.icard h3{left:22px}.sticky{min-height:0}.page{padding:30px 34px 44px;background:var(--holes-s) 7px 0/10px 20px no-repeat space,var(--holes-s) calc(100% - 7px) 0/10px 20px no-repeat space,var(--grain),var(--sheet)}.page::before{left:24px}.page::after{right:24px}.page .sheet-head{font-size:10.5px}.page .sheet-head span:first-child{display:none}.doc .wrap{padding:0 10px}.eor{letter-spacing:.22em}}
@media (max-width:380px){.brand{gap:8px;font-size:15.5px}.btn.sm{padding:0 11px;font-size:13.5px}.sheet-head{font-size:9.5px;letter-spacing:.05em;white-space:nowrap}}
@media (prefers-reduced-motion:reduce){html{scroll-behavior:auto}*,*::before,*::after{animation:none!important;transition:none!important}}`;
