// Safety net: catches unexpected errors, so a crash is never silent.
// A plain script, loaded before the app, so it also works when the app itself fails to start.
// The list (last 20) stays on this device; the user can copy or clear it in Settings → Privacy.
(function () {
  'use strict';
  const KEY = 'pc-errlog', MAX = 20;
  let dismissed = false;

  function read() {
    try { return JSON.parse(localStorage.getItem(KEY) || '[]'); } catch (e) { return []; }
  }

  // Things browsers report that are not a fault in the app
  const NOISE = /ResizeObserver|^Script error\.?$/i;
  // Normal refusals (no internet, microphone not allowed, playback interrupted): noted, but no banner
  const QUIET = /Failed to fetch|NetworkError|Load failed|AbortError|NotAllowedError|interrupted by/i;

  // Old and new files mixed (just after an update, GitHub still hands out some old copies for a few minutes): the app
  // cannot start ("does not provide an export named …"). Then throw the saved copies away and load once more, fresh.
  // Only once per few minutes (sessionStorage survives the reload), only online; otherwise the banner as usual.
  const MIXED = /provide an export named|Importing a module script failed|dynamically imported module|ambiguous indirect export/i;
  const RETRY = 'pc-fresh-reload';

  function freshReload(msg) {
    if (window.pcVersion || !MIXED.test(msg) || !navigator.onLine) return false;
    try {
      const last = +sessionStorage.getItem(RETRY) || 0;
      if (Date.now() - last < 3 * 60e3) return false;   // tried already: show the banner
      sessionStorage.setItem(RETRY, String(Date.now()));
    } catch (e) { return false; }
    const go = () => setTimeout(() => location.reload(), 1500);   // a moment for the new files to arrive everywhere
    if (window.caches) {
      // only the app's own copies: the piano sounds (pc-grand-…) stay
      caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('pc-app-')).map((k) => caches.delete(k)))).then(go, go);
    } else go();
    return true;
  }

  function version() {
    return window.pcVersion || 'app did not start';
  }

  function report(err, where) {
    const name = (err && err.name) || '';
    const msg = String((err && err.message) || err || 'Unknown error').slice(0, 300);
    if (NOISE.test(msg)) return;
    // no page address: it can hold a private song link. Addresses inside the error lose their "?…" part too.
    const clean = (t) => String(t || '').replace(/\?[^\s:)]*/g, '');
    const list = read();
    list.push({
      at: new Date().toISOString(),
      version: version(),
      error: clean(name && !msg.startsWith(name) ? name + ': ' + msg : msg),
      where: clean((err && err.stack) || where).slice(0, 600)
    });
    try { localStorage.setItem(KEY, JSON.stringify(list.slice(-MAX))); } catch (e) { /* full: skip */ }
    if (freshReload(msg)) return;
    if (!QUIET.test(name + ' ' + msg)) showBanner();
  }

  function text() {
    return 'Part Coach problem details\n' + navigator.userAgent + '\n\n'
      + read().map((x) => x.at + ' · ' + x.version + '\n' + x.error + '\n' + x.where).join('\n\n');
  }

  async function copy() {
    try { await navigator.clipboard.writeText(text()); return true; } catch (e) { return false; }
  }

  function button(label, run, cls) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    if (cls) b.className = cls;
    b.addEventListener('click', () => run(b));
    return b;
  }

  function showBanner() {
    if (dismissed || document.getElementById('errBanner')) return;
    if (!document.body) { document.addEventListener('DOMContentLoaded', showBanner, { once: true }); return; }
    const box = document.createElement('div');
    box.id = 'errBanner';
    box.className = 'err-banner';
    box.setAttribute('role', 'alert');
    const p = document.createElement('span');
    p.textContent = 'Something went wrong. Your saved songs are still on this device.';
    box.append(
      p,
      button('Reload', () => location.reload(), 'primary'),
      button('Copy details', async (b) => { b.textContent = (await copy()) ? 'Copied' : 'Couldn’t copy'; }),
      button('Close', () => { dismissed = true; box.remove(); })   // not again until the app is reopened
    );
    document.body.append(box);
  }

  window.addEventListener('error', (e) => {
    if (e.filename && !e.filename.startsWith(location.origin)) return;   // a browser extension, not us
    report(e.error || e.message, e.filename + ':' + e.lineno);
  });
  // a file of the app that could not be loaded (these events reach only a listener with "true", the capture phase)
  window.addEventListener('error', (e) => {
    if (e.target && e.target.tagName === 'SCRIPT') report('A file of the app could not be loaded', e.target.src || 'js/lib');
  }, true);
  window.addEventListener('unhandledrejection', (e) => report(e.reason, 'promise'));

  window.pcErrors = { count: () => read().length, copy, clear() { try { localStorage.removeItem(KEY); } catch (e) { /* nothing to clear */ } } };
})();
