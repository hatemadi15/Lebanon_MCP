// Records the demo video, public/demo/lebanon-course-planner-demo.mp4, from live answers.
//
// Each scene shows a question a student asks, the tool an assistant calls for it, and the real result
// from the planner's no-sign-in endpoint. The video is labelled as live server answers, not a
// ChatGPT or Claude session (it is not one).
//
// Needs Playwright with Chromium, and ffmpeg. Run: node scripts/demo/record-demo.cjs
// DEMO_BASE_URL points it at another deployment (default: production).
'use strict';
const { chromium } = require('playwright');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const ROOT = path.join(__dirname, '..', '..');
const BASE = (process.env.DEMO_BASE_URL || 'https://lebanon-course-planner.vercel.app').replace(/\/+$/, '');
const OUT = path.join(ROOT, 'public', 'demo', 'lebanon-course-planner-demo.mp4');
const FONTS = path.join(ROOT, 'public', 'fonts');
const SWIPE = path.join(ROOT, 'public', 'marks', 'swipe.svg');

const QUESTIONS = [
  {
    key: 'schedule',
    ask: 'Make me a Spring 2026-2027 schedule at AUB with CMPS 202, MATH 218 and ENGL 206, no classes before 10am.',
    tool: 'generate_schedules',
    args: { term: 'Spring 2026-2027', institution: 'AUB', required_courses: ['CMPS 202', 'MATH 218', 'ENGL 206'], earliest_start: '10:00', limit: 3 },
    hold: 9000,
  },
  {
    key: 'electives',
    ask: 'Which technical electives count for CCE at AUB, and which are offered in Spring 2026-2027?',
    tool: 'search_courses',
    args: { term: 'Spring 2026-2027', institution: 'AUB', counts_for: { program: 'CCE', kind: 'electives' }, limit: 8 },
    hold: 8000,
  },
  {
    key: 'clash',
    ask: 'At AUB in Spring 2026-2027, can I take CRNs 20831 and 22102 together?',
    tool: 'check_conflicts',
    args: { term: 'Spring 2026-2027', institution: 'AUB', crns: ['20831', '22102'] },
    hold: 7000,
  },
  {
    key: 'prereq',
    ask: 'What are the prerequisites for EECE 338, and what does it cover?',
    tool: 'get_course_info',
    args: { course: 'EECE 338', institution: 'AUB' },
    hold: 7000,
  },
  {
    key: 'notOffered',
    ask: 'Is EECE 503F offered this semester?',
    tool: 'get_sections',
    args: { term: 'Fall 2026', course: 'EECE 503F', institution: 'AUB' },
    hold: 8000,
  },
];

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

async function callTool(name, args, id) {
  const res = await fetch(`${BASE}/public/mcp`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
    body: JSON.stringify({ jsonrpc: '2.0', id, method: 'tools/call', params: { name, arguments: args } }),
  });
  const text = await res.text();
  const body = text.trim().startsWith('{')
    ? JSON.parse(text)
    : JSON.parse(text.split('\n').filter((l) => l.startsWith('data:')).map((l) => l.slice(5)).join(''));
  if (!body.result || body.result.isError) throw new Error(`${name} failed: ${text.slice(0, 300)}`);
  return body.result.structuredContent;
}

const callText = (tool, args) =>
  `${tool}(${Object.entries(args)
    .map(([k, v]) => `\n  ${k}: ${JSON.stringify(v)}`)
    .join(',')}\n)`;

const KIND = { Lecture: 'LEC', Lab: 'LAB', Recitation: 'REC' };
const DAY = { M: 0, T: 1, W: 2, R: 3, F: 4 };
const toMin = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

function week(option) {
  const blocks = [];
  option.courses.forEach((c, i) => {
    for (const s of c.sections) {
      for (const m of s.meetings) {
        if (!m.start || m.start === 'TBA') continue;
        for (const d of m.days.split('')) if (d in DAY) blocks.push({ day: DAY[d], start: toMin(m.start), end: toMin(m.end), course: c.course, kind: KIND[s.type] || s.type.slice(0, 3).toUpperCase(), tone: 'abc'[i % 3] });
      }
    }
  });
  const from = Math.floor(Math.min(...blocks.map((b) => b.start)) / 60) * 60;
  const to = Math.ceil(Math.max(...blocks.map((b) => b.end)) / 60) * 60;
  const span = to - from;
  const hours = Array.from({ length: span / 60 + 1 }, (_, i) => from / 60 + i);
  const cols = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri']
    .map((_, d) => {
      const bs = blocks.filter((b) => b.day === d);
      const inner = bs.length
        ? bs.map((b) => `<div class="ev ${b.tone}" style="top:${((b.start - from) / span) * 100}%;height:${((b.end - b.start) / span) * 100}%"><b>${esc(b.course)}</b><span>${esc(b.kind)}</span></div>`).join('')
        : '';
      return `<div class="col">${inner}</div>`;
    })
    .join('');
  return `<div class="tt" style="--rows:${span / 60}"><span></span>${['Mon', 'Tue', 'Wed', 'Thu', 'Fri'].map((d) => `<span class="dn">${d}</span>`).join('')}
<div class="times">${hours.map((h, i) => `<span style="top:${(i / (hours.length - 1)) * 100}%">${h}:00</span>`).join('')}</div>${cols}</div>`;
}

const results = {
  schedule: (r) => {
    const o = r.options[0];
    const rows = o.courses
      .flatMap((c) => c.sections.map((s) => `<tr><td>${esc(c.course)} ${esc(s.section)}</td><td>${esc(KIND[s.type] || s.type)}</td><td>${esc(s.meetings.map((m) => `${m.days} ${m.start}–${m.end}`).join(', '))}</td><td>CRN ${esc(s.crn)}</td></tr>`))
      .join('');
    return `<p class="lbl">Option 1 of ${r.found} · ${esc(r.term.name)}</p><p class="sum">${esc(o.summary)}</p>${week(o)}<table class="mono small">${rows}</table>`;
  },
  electives: (r) => {
    const cf = r.counts_for;
    const rows = r.results.map((c) => `<tr><td>${esc(c.course)}</td><td>${esc(c.title)}</td><td>${c.total_sections} section${c.total_sections === 1 ? '' : 's'}</td></tr>`).join('');
    return `<p class="lbl">${esc(cf.catalogue)}</p><p class="sum">${esc(cf.program)}</p><p class="note">Lists: ${esc(cf.lists.slice(0, 4).join(' · '))}</p><p class="big">${cf.offered_this_term} of these courses have sections in ${esc(r.term.name)}</p><table class="mono">${rows}</table>`;
  },
  clash: (r) => {
    const rows = r.conflicts.map((c) => `<tr><td>${esc(c.day)}</td><td>${esc(c.overlap)}</td><td>${esc(c.a.course)} (${esc(c.a.crn)}) × ${esc(c.b.course)} (${esc(c.b.crn)})</td></tr>`).join('');
    return `<p class="lbl">${esc(r.term.name)}</p><p class="big red">${r.conflict_free ? 'No clash' : 'These two sections clash'}</p><table class="mono">${rows}</table><p class="lbl gap">Also needed</p><ul>${r.missing_components.map((m) => `<li>${esc(m)}</li>`).join('')}</ul>`;
  },
  prereq: (r) => {
    const c = r.catalogue;
    return `<p class="lbl">${esc(c.source)}</p><p class="sum">${esc(r.course)} · ${esc(c.title)}</p><p class="big">Prerequisites: ${esc(c.prerequisites)}</p><p class="desc">${esc(c.description.split('. ').slice(0, 2).join('. '))}.</p><p class="note">Listed in ${r.listed_in.length} program lists, e.g. ${esc(r.listed_in.slice(0, 2).map((x) => x.list).join(' and '))}.</p>`;
  },
  notOffered: (r) =>
    `<p class="lbl">${esc(r.term.name)}</p><p class="big">${esc(r.message)}</p><p class="note">${esc(r.note || '')}</p><p class="lbl gap">EECE 503 special topics this term</p><table class="mono">${(r.same_number_this_term || []).map((c) => `<tr><td>${esc(c.course)}</td><td>${esc(c.title)}</td></tr>`).join('')}</table>`,
};

function page(data, notice, recorded) {
  const font = (file) => `url(file://${path.join(FONTS, file)}) format("woff2")`;
  const scenes = QUESTIONS.map(
    (q, i) => `<section class="scene" data-hold="${q.hold}">
<div class="cols"><div><p class="kicker"><b>${String(i + 1).padStart(2, '0')}</b>Ask</p><p class="q" data-text="${esc(q.ask)}"></p>
<p class="kicker gap">Tool the assistant calls</p><pre class="call">${esc(callText(q.tool, q.args))}</pre></div>
<div class="result">${results[q.key](data[q.key])}</div></div></section>`,
  );
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><style>
@font-face{font-family:"Young Serif";src:${font('young-serif-latin-400.woff2')}}
@font-face{font-family:"IBM Plex Sans";font-weight:400;src:${font('ibm-plex-sans-latin-400.woff2')}}
@font-face{font-family:"IBM Plex Sans";font-weight:600;src:${font('ibm-plex-sans-latin-600.woff2')}}
@font-face{font-family:"IBM Plex Mono";font-weight:400;src:${font('ibm-plex-mono-latin-400.woff2')}}
@font-face{font-family:"IBM Plex Mono";font-weight:500;src:${font('ibm-plex-mono-latin-500.woff2')}}
@font-face{font-family:"Caveat";font-weight:600;src:${font('caveat-latin-600.woff2')}}
*{box-sizing:border-box}body{margin:0;width:1280px;height:720px;overflow:hidden;background:#f3efe6;color:#1c1b17;font:17px/1.5 "IBM Plex Sans",sans-serif}
.top{position:absolute;inset:0 0 auto;height:64px;display:flex;align-items:center;justify-content:space-between;padding:0 48px;border-bottom:1.5px solid #1c1b17}
.brand{display:flex;align-items:center;gap:12px;font:21px "Young Serif",serif}.brand svg{width:32px;height:32px}
.live{font:500 12px "IBM Plex Mono",monospace;letter-spacing:.1em;text-transform:uppercase;color:#55514a}
.scene{position:absolute;inset:64px 0 34px;padding:30px 48px 0;opacity:0;transition:opacity .45s}.scene.on{opacity:1}
.foot{position:absolute;inset:auto 0 0;height:34px;display:flex;align-items:center;justify-content:space-between;padding:0 48px;border-top:1px dashed #d5cdbd;font:400 11.5px "IBM Plex Mono",monospace;color:#55514a}
.cols{display:grid;grid-template-columns:430px 1fr;gap:44px;height:100%}
.kicker{display:flex;gap:10px;margin:0 0 12px;font:500 12px "IBM Plex Mono",monospace;letter-spacing:.12em;text-transform:uppercase;color:#55514a}.kicker b{font-weight:500;color:#0f6b45}.gap{margin-top:26px}
.q{min-height:150px;margin:0;font:30px/1.22 "Young Serif",serif}
.q::after{content:"";display:inline-block;width:3px;height:1em;margin-left:3px;background:#0f6b45;vertical-align:-3px;animation:blink .9s steps(1) infinite}.q.done::after{display:none}
@keyframes blink{50%{opacity:0}}
.call{margin:0;padding:14px 16px;border:1.5px dashed #55514a;border-radius:12px;background:#fffdf7;font:400 13px/1.5 "IBM Plex Mono",monospace;white-space:pre-wrap;opacity:0;transform:translateY(6px);transition:.4s}.call.on{opacity:1;transform:none}
.result{align-self:start;max-height:100%;overflow:hidden;padding:20px 24px;border:1.5px solid #1c1b17;border-radius:4px;background:#fffdf7;box-shadow:7px 7px 0 #ffe169;opacity:0;transform:translateY(8px);transition:.5s}.result.on{opacity:1;transform:none}
.lbl{margin:0 0 4px;font:500 11.5px "IBM Plex Mono",monospace;letter-spacing:.1em;text-transform:uppercase;color:#55514a}
.sum{margin:0 0 10px;font:22px/1.25 "Young Serif",serif}.big{margin:6px 0 12px;font-size:19px;font-weight:600}.red{color:#b8392a}.note,.desc{margin:0 0 10px;color:#55514a;font-size:15px}
table{width:100%;border-collapse:collapse}td{padding:5px 8px 5px 0;border-top:1px dashed #d5cdbd;vertical-align:top}.mono td{font:400 13.5px "IBM Plex Mono",monospace}.small td{font-size:12.5px}
ul{margin:0;padding-left:20px;color:#55514a;font-size:14.5px}
.tt{position:relative;display:grid;grid-template-columns:40px repeat(5,1fr);margin:6px 0 12px}
.tt::before{content:"";position:absolute;inset:22px 0 0 0;background:repeating-linear-gradient(#e1ede3 0 calc(100%/var(--rows)),transparent calc(100%/var(--rows)) calc(200%/var(--rows)))}
.dn{height:22px;font:500 10.5px/22px "IBM Plex Mono",monospace;letter-spacing:.08em;text-align:center;text-transform:uppercase;color:#55514a}
.times{position:relative;height:220px}.times span{position:absolute;left:0;font:400 10px "IBM Plex Mono",monospace;color:#55514a;transform:translateY(-50%)}.times span:first-child{transform:none}
.col{position:relative;height:220px;border-left:1px dotted #d5cdbd}
.ev{position:absolute;left:3px;right:3px;padding:4px 5px;border-radius:3px 7px 4px 8px;mix-blend-mode:multiply;font:500 10.5px/1.2 "IBM Plex Mono",monospace;overflow:hidden}.ev span{display:block;font-size:9.5px;opacity:.75}
.ev.a{background:#ffe169}.ev.b{background:#ffc2d9}.ev.c{background:#bfd6ff}
.title{display:flex;flex-direction:column;justify-content:center;height:100%;max-width:900px}
.title h1{margin:0 0 22px;font:400 64px/1.04 "Young Serif",serif}
mark{padding:0 .1em;margin:0 -.04em;color:inherit;background:url(file://${SWIPE}) 0 .4em/100% .8em no-repeat}
.title p{max-width:44em;margin:0 0 14px;color:#55514a;font-size:20px}
.url{display:inline-block;margin-top:10px;padding:12px 18px;border:2px solid #1c1b17;border-radius:10px;background:#0f6b45;color:#fff;font:600 20px "IBM Plex Sans";box-shadow:4px 4px 0 #1c1b17}
</style></head><body>
<header class="top"><span class="brand"><svg viewBox="0 0 64 64" aria-hidden="true"><rect width="64" height="64" rx="14" fill="#0F6B45"/><g fill="#fff" transform="translate(32 32) scale(.8) translate(-32 -30.5)"><rect x="22" y="8" width="20" height="8" rx="2.5"/><rect x="14" y="20" width="36" height="8" rx="2.5"/><rect x="6" y="32" width="52" height="8" rx="2.5"/><rect x="28.5" y="44" width="7" height="9" rx="2"/></g></svg>Lebanon Course Planner</span><span class="live">Live answers · ${esc(BASE.replace(/^https?:\/\//, ''))}</span></header>
<section class="scene" data-hold="5200"><div class="title"><h1>Plan a timetable that <mark>doesn’t clash</mark></h1>
<p>A connector for Claude and ChatGPT. Below are live answers from the planner: the question a student asks, the tool the assistant calls for it, and what the planner sends back.</p>
<p class="live">Recorded ${esc(recorded)} · Timetables from Resis (resis.org), built by René Adaimi</p></div></section>
${scenes.join('\n')}
<section class="scene" data-hold="5200"><div class="title"><h1>Add it to Claude or ChatGPT</h1>
<p>${esc(notice)}</p><span class="url">${esc(BASE.replace(/^https?:\/\//, ''))}</span></div></section>
<footer class="foot"><span>Lebanon Course Planner · not an official AUB or LAU service</span><span>Sections, times and seats from Resis · AUB catalogue used with permission</span></footer>
<script>
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function type(el) {
  const text = el.dataset.text; const step = Math.max(14, 1500 / text.length);
  for (let i = 1; i <= text.length; i++) { el.textContent = text.slice(0, i); await wait(step); }
  el.classList.add('done');
}
(async () => {
  await document.fonts.ready; await wait(400);
  const scenes = [...document.querySelectorAll('.scene')];
  for (const [i, s] of scenes.entries()) {
    s.classList.add('on');
    const q = s.querySelector('.q');
    if (q) { await wait(450); await type(q); await wait(450); s.querySelector('.call').classList.add('on'); await wait(1000); s.querySelector('.result').classList.add('on'); }
    await wait(Number(s.dataset.hold));
    if (i < scenes.length - 1) { s.classList.remove('on'); await wait(500); }
  }
  window.__done = true;
})();
</script></body></html>`;
}

(async () => {
  const data = {};
  let id = 1;
  for (const q of QUESTIONS) data[q.key] = await callTool(q.tool, q.args, id++);
  const recorded = new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Beirut' });
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lcp-demo-'));
  const file = path.join(tmp, 'demo.html');
  fs.writeFileSync(file, page(data, data.schedule.notice, recorded));

  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, recordVideo: { dir: tmp, size: { width: 1280, height: 720 } } });
  const tab = await context.newPage();
  await tab.goto(`file://${file}`);
  await tab.waitForFunction(() => window.__done === true, null, { timeout: 180000, polling: 500 });
  await tab.waitForTimeout(600);
  const webm = await tab.video().path();
  await context.close();
  await browser.close();

  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', webm, '-vf', 'fps=30,format=yuv420p', '-c:v', 'libx264', '-preset', 'slow', '-crf', '26', '-movflags', '+faststart', '-an', OUT]);
  const mb = (fs.statSync(OUT).size / 1024 / 1024).toFixed(1);
  console.log(`Saved ${path.relative(ROOT, OUT)} (${mb} MB)`);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
