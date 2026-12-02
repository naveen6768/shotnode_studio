// Rebranding shim for the embedded studio UI (OSS @hyperframes/studio).
// The studio renders its own SVG wordmark + a desktop-app handoff button; the
// desktop shell swaps the wordmark for ShotNode and hides the handoff (its
// download flow points at the upstream product). Attribution stays in NOTICE —
// this only changes what the user sees, never the license or the code.
export const REBRAND_SCRIPT = `
(() => {
  if (window.__shotnodeRebrand) return;
  window.__shotnodeRebrand = true;

  const BRAND_HTML =
    '<span style="display:inline-flex;align-items:baseline;gap:5px;' +
    'font-family:system-ui,-apple-system,sans-serif;font-weight:700;font-size:13.5px;' +
    'letter-spacing:-0.01em;color:var(--color-text-0,#f4f4f5);white-space:nowrap">' +
    'ShotNode<span style="font-weight:500;opacity:.55">Studio</span></span>';

  const HANDOFF_RE = /(Open in desktop app|Install the desktop app|Finish installing|Opening in the app)/;

  function sweep(root) {
    try {
      for (const svg of root.querySelectorAll('svg[aria-label="Hyperframes"], svg[aria-label="HyperFrames"]')) {
        const span = document.createElement('span');
        span.innerHTML = BRAND_HTML;
        svg.replaceWith(span.firstElementChild ?? span);
      }
      for (const b of root.querySelectorAll('button, a, [role="button"]')) {
        const t = (b.textContent || '').trim();
        if (HANDOFF_RE.test(t)) b.style.display = 'none';
      }
      if (document.title.startsWith('HyperFrames')) document.title = 'ShotNode Studio';
    } catch { /* mid-render; sweep again */ }
  }

  const run = () => sweep(document);
  run();
  const obs = new MutationObserver(() => run());
  const start = () => {
    if (document.documentElement) {
      obs.observe(document.documentElement, { childList: true, subtree: true });
    } else {
      setTimeout(start, 200);
    }
  };
  start();
  // React can replace observed nodes wholesale early on; keep sweeping briefly.
  let n = 0;
  const iv = setInterval(() => { run(); if (++n > 20) clearInterval(iv); }, 500);
})();
`;

export function attachRebrand(win) {
  const apply = () => {
    if (win.isDestroyed()) return;
    const url = win.webContents.getURL();
    if (url && url.startsWith('http://127.0.0.1')) {
      win.webContents.executeJavaScript(REBRAND_SCRIPT, true).catch(() => {});
    }
  };
  win.webContents.on('did-finish-load', apply);
  win.webContents.on('dom-ready', apply);
}
