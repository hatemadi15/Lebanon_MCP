import type { Config } from '../config.js';

export const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]!);

export function page(title: string, body: string): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHtml(title)}</title>
<style>
:root{--bg:#fafaf9;--fg:#1c1917;--muted:#57534e;--card:#fff;--line:#e7e5e4;--accent:#0f766e}
@media (prefers-color-scheme:dark){:root{--bg:#1c1917;--fg:#f5f5f4;--muted:#a8a29e;--card:#292524;--line:#44403c;--accent:#2dd4bf}}
body{margin:0;background:var(--bg);color:var(--fg);font:16px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif}
main{max-width:34rem;margin:3rem auto;padding:0 1rem}
.card{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:1.5rem}
h1{font-size:1.35rem;margin:0 0 .75rem}p,li{color:var(--muted)}
label{display:block;font-weight:600;margin:.75rem 0 .35rem}
input{width:100%;box-sizing:border-box;padding:.6rem .7rem;border:1px solid var(--line);border-radius:8px;background:var(--bg);color:var(--fg);font-size:1rem}
button{margin-top:1rem;width:100%;padding:.65rem;border:0;border-radius:8px;background:var(--accent);color:#fff;font-size:1rem;font-weight:600;cursor:pointer}
.small{font-size:.85rem}.err{color:#b91c1c}code{font-size:.9em}
</style></head><body><main><div class="card">${body}</div></main></body></html>`;
}

export function landingPage(config: Config): string {
  return page(
    'Lebanon Course Planner',
    `<h1>Lebanon Course Planner (MCP)</h1>
<p>A connector for Claude and ChatGPT that helps AUB students build conflict-free timetables. LAU support is planned.</p>
<p>MCP endpoint: <code>${escapeHtml(config.mcpUrl)}</code></p>
<p class="small">Planning aid only. It cannot register you for courses. Always verify on your university's official system.
See the <a href="/privacy">privacy notice</a>.</p>`,
  );
}

export function privacyPage(_config: Config): string {
  return page(
    'Privacy',
    `<h1>Privacy notice (draft)</h1>
<ul>
<li>Course data shown by this service is public timetable data.</li>
<li>If you sign in, we store a keyed hash of your university e-mail address (not the address itself), your e-mail domain, and the schedules you choose to save.</li>
<li>We never ask for or store passwords. Sign-in tokens are stored only as hashes.</li>
<li>Logs contain no e-mail addresses, IP addresses, tokens or schedule contents.</li>
<li>You can delete everything stored about you at any time with the <code>delete_my_data</code> tool.</li>
</ul>
<p class="small">This is a draft and has not been reviewed.</p>`,
  );
}
