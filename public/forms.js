// Sign-in forms: show progress and stop double submits. A second submit of the
// code form would arrive after the first one used the code up, and replace the
// "signed in" page with an error. Copy buttons copy the connector URL, and so does
// the "open ChatGPT" link.
// The pages work without this script.
(() => {
  document.addEventListener('submit', (e) => {
    const form = e.target;
    if (!(form instanceof HTMLFormElement)) return;
    if (form.dataset.sent) {
      e.preventDefault();
      return;
    }
    form.dataset.sent = '1';
    const button = form.querySelector('button[data-busy]');
    if (button) {
      button.dataset.label = button.textContent;
      button.textContent = button.dataset.busy;
      button.setAttribute('aria-disabled', 'true');
    }
  });
  // Back/forward restores pages from cache: make their forms usable again.
  window.addEventListener('pageshow', () => {
    for (const form of document.querySelectorAll('form[data-sent]')) {
      delete form.dataset.sent;
      const button = form.querySelector('button[data-busy]');
      if (button && button.dataset.label) {
        button.textContent = button.dataset.label;
        button.removeAttribute('aria-disabled');
      }
    }
  });
  // Copy buttons stay hidden without this script; the URL can still be selected by hand.
  for (const button of document.querySelectorAll('button[data-copy]')) button.hidden = false;
  document.addEventListener('click', async (e) => {
    const button = e.target instanceof Element ? e.target.closest('button[data-copy]') : null;
    if (!button) return;
    try {
      await navigator.clipboard.writeText(button.dataset.copy);
      button.textContent = 'Copied';
      setTimeout(() => (button.textContent = 'Copy'), 1500);
    } catch {
      // No clipboard access: select the URL so it can be copied by hand.
      const target = document.getElementById(button.getAttribute('aria-controls') || '');
      if (target) getSelection().selectAllChildren(target);
    }
  });
  // "Open ChatGPT" links: ChatGPT can't pre-fill a server URL, so copy it on the way out and say so.
  document.addEventListener('click', (e) => {
    const link = e.target instanceof Element ? e.target.closest('a[data-copy-url]') : null;
    if (!link || !navigator.clipboard) return;
    const note = document.getElementById(link.dataset.note || '');
    navigator.clipboard.writeText(link.dataset.copyUrl).then(
      () => note && (note.textContent = 'Copied the connector URL. In ChatGPT, click + then Add custom MCP server, and paste it into Server URL.'),
      () => note && (note.textContent = 'Copy the connector URL above, then in ChatGPT click + then Add custom MCP server.'),
    );
  });
})();
