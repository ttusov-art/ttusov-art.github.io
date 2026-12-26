// Service worker: lets Part Coach open without internet, and keeps every start to one version of the app.
//
// How it works:
// - The page (index.html) is always asked for from the network first, past GitHub's saved copies, so an update always
//   arrives. Its version number (APP_VERSION) decides which version all of that start's files belong to.
// - Every app file is then asked for as "file?v=<version>". GitHub keeps its copies per address, so a new address per
//   version is never an old copy: old and new files are not mixed just after an upload (3.1.11).
// - Saved copies are kept as one set per version (pc-app-set-3.1.13). When a set has every file, it is marked
//   complete and older sets are thrown away. A saved copy is used only from the start's own set: on a weak signal a
//   slow file waits for the network rather than taking another version's copy.
// - No internet, an error from the site, or a page slower than 4 s: the page comes from the newest complete set, and
//   so do all its files, at once.
// Songs are not stored here: they live in the app's own library (IndexedDB). Keys (keys/) and files outside
// APP_FILES (the PDF reader, links.json) are saved one copy each, network first, as before.

const SET = 'pc-app-set-';       // + version: one complete set of the app's files
const EXTRA = 'pc-app-extra';    // everything else, one copy per file
const OLD = 'pc-app-v1';         // before 3.1.13: one copy per file, versions mixed
const SLOW_MS = 4000;            // weak signal: after this long, use the saved copy
const DONE = '/__complete';      // in a set: every file is there
const CLIENT = '/__client/';     // in EXTRA: which version each open page runs (a service worker forgets after 30 s idle)
const LAST = '/__last';          // in EXTRA: the version of the last page handed out

// Everything the app needs to start and play (tests/test_offline.py checks this list against index.html).
// later: pdf.min.js and pdf.worker.min.js (1.4 MB) are saved on first use, not here; add them if members need PDF import offline
const APP_FILES = [
  './',
  'js/beat.js',
  'js/bookmarks.js',
  'js/choices.js',
  'js/errors.js',
  'js/theme.js',
  'js/inbox.js',
  'js/judge.js',
  'js/mic.js',
  'js/mic-choice.js',
  'js/prefs.js',
  'js/ranges.js',
  'js/share.js',
  'js/sound.js',
  'js/state.js',
  'js/storage.js',
  'js/target.js',
  'js/time.js',
  'js/timing.js',
  'js/lib/beats.js',
  'js/lib/changes.js',
  'js/lib/claps.js',
  'js/lib/diff.js',
  'js/lib/fft.js',
  'js/lib/format.js',
  'js/lib/key.js',
  'js/lib/live-pitch.js',
  'js/lib/lyric-sheet.js',
  'js/lib/lyric-parts.js',
  'js/lib/music.js',
  'js/lib/onsets.js',
  'js/lib/pdf-table.js',
  'js/lib/pitch.js',
  'js/lib/ranges.js',
  'js/lib/session.js',
  'js/lib/stretch.js',
  'js/lib/version.js',
  'js/lib/warmup.js',
  'js/lib/wav.js',
  'js/lib/zip.js',
  'js/ui/appearance.js',
  'js/ui/approver-request.js',
  'js/ui/admin.js',
  'js/ui/approver.js',
  'js/ui/beat-editor.js',
  'js/ui/bookmarks.js',
  'js/ui/calibration.js',
  'js/ui/checkup-report.js',
  'js/ui/checkup.js',
  'js/ui/colors.js',
  'js/ui/delays.js',
  'js/ui/edit-view.js',
  'js/ui/editor-folds.js',
  'js/ui/edits.js',
  'js/ui/fall-keys.js',
  'js/ui/fall-view.js',
  'js/ui/flick.js',
  'js/ui/full-screen.js',
  'js/ui/lane-box.js',
  'js/ui/graph-keys.js',
  'js/ui/graph-tiles.js',
  'js/ui/graph-touch.js',
  'js/ui/graph.js',
  'js/ui/guide-tone.js',
  'js/ui/jump-menu.js',
  'js/ui/practise-menu.js',
  'js/lib/checkup-parts.js',
  'js/ui/haptics.js',
  'js/ui/key-column.js',
  'js/ui/key-view.js',
  'js/ui/run-numbers.js',
  'js/ui/library.js',
  'js/ui/open-song.js',
  'js/ui/setup-guide.js',
  'js/ui/separate.js',
  'js/ui/sessions.js',
  'js/ui/load-files.js',
  'js/encode.js',
  'js/ui/line-tools.js',
  'js/ui/live-voice.js',
  'js/ui/loop.js',
  'js/ui/lyric-editor.js',
  'js/ui/media.js',
  'js/ui/messages.js',
  'js/ui/metronome.js',
  'js/ui/moderator-inbox.js',
  'js/ui/modes.js',
  'js/ui/note-editor.js',
  'js/ui/overview.js',
  'js/ui/own-edits.js',
  'js/ui/piano-intervals.js',
  'js/ui/piano-loop.js',
  'js/ui/piano.js',
  'js/ui/pick-songs.js',
  'js/ui/player.js',
  'js/ui/practice-lists.js',
  'js/ui/practice.js',
  'js/ui/playlist.js',
  'js/ui/repeats.js',
  'js/ui/reports.js',
  'js/ui/review.js',
  'js/ui/share-file.js',
  'js/ui/my-things.js',
  'js/ui/share-links.js',
  'js/ui/sheet-loop.js',
  'js/ui/sheet-pdf.js',
  'js/ui/sheet-shapes.js',
  'js/ui/sheet.js',
  'js/ui/sound-pop.js',
  'js/ui/speed.js',
  'js/ui/suggest.js',
  'js/ui/takes.js',
  'js/ui/take-insights.js',
  'js/ui/unpublished.js',
  'js/ui/updates.js',
  'js/ui/usage.js',
  'js/ui/warmup.js',
  'js/ui/wizard.js',
  'css/piano.css',
  'css/sheet.css',
  'css/windows.css',
  'css/practice.css',
  'css/screens.css',
  'css/editor.css',
  'css/wizard.css',
  'css/fall.css',
  'manifest.webmanifest',
  'icon.svg',
  'icon-192.png',
  'icon-512.png',
  'icon-paused-192.png',
  'icon-paused-512.png',
  'favicon-32.png',
  'lib/lame.min.js',
  'fonts/fonts.css',
  'fonts/bricolage-grotesque-latin-opsz-normal.woff2',
  'fonts/bricolage-grotesque-latin-ext-opsz-normal.woff2',
  'fonts/ibm-plex-mono-latin-400-normal.woff2',
  'fonts/ibm-plex-mono-latin-500-normal.woff2',
  'fonts/ibm-plex-mono-latin-600-normal.woff2',
  'fonts/ibm-plex-mono-latin-ext-400-normal.woff2',
  'fonts/ibm-plex-mono-latin-ext-500-normal.woff2',
  'fonts/ibm-plex-mono-latin-ext-600-normal.woff2',
  'fonts/ibm-plex-sans-latin-400-normal.woff2',
  'fonts/ibm-plex-sans-latin-500-normal.woff2',
  'fonts/ibm-plex-sans-latin-600-normal.woff2',
  'fonts/ibm-plex-sans-latin-ext-400-normal.woff2',
  'fonts/ibm-plex-sans-latin-ext-500-normal.woff2',
  'fonts/ibm-plex-sans-latin-ext-600-normal.woff2'
];

// one saved copy per file: "?tenor" and "index.html" are the same page as "./"
const keyOf = (u) => new URL(u, self.location).pathname.replace(/index\.html$/, '');
const PAGE = keyOf('./');
// Only code is kept per version (the page, scripts, styles): fonts and pictures do no harm when mixed, so they are
// saved one copy each and are not downloaded again with every update.
const isCode = (f) => keyOf(f) === PAGE || /\.(js|css|webmanifest)$/.test(keyOf(f));
const CODE = APP_FILES.filter(isCode);
const STEADY = APP_FILES.filter((f) => !isCode(f));
const IN_SET = new Set(CODE.map(keyOf));

// is version a newer than b? (the same as js/lib/version.js; a service worker cannot import that module)
function newer(a, b) {
  const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number);
  if ([...x, ...y].some(Number.isNaN)) return false;
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  return false;
}

function versionIn(text) {
  const m = /const APP_VERSION='([^']+)'/.exec(text);
  return m ? m[1].trim() : null;
}

// the address to ask the network for: past GitHub's copy of an older version
function fresh(url, v) {
  const u = new URL(url);
  u.searchParams.set('v', v);
  return u.href;
}

// The browser keeps scripts in its own memory too, and a reload can take them from there without asking this worker
// (GitHub says "keep for 10 minutes"). Everything handed out from a set says "ask again", so a reload stays in its set.
function askAgain(res) {
  if (!res || res.type === 'opaque' || res.type === 'error') return res;
  const headers = new Headers(res.headers);
  headers.set('Cache-Control', 'no-cache');
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
}

// ---- which version each open page runs ----
async function remember(clientId, v) {
  const extra = await caches.open(EXTRA);
  await extra.put(LAST, new Response(v));
  if (clientId) await extra.put(CLIENT + clientId, new Response(v));
}
async function versionOf(clientId) {
  const extra = await caches.open(EXTRA);
  const r = (clientId && await extra.match(CLIENT + clientId)) || await extra.match(LAST);
  return r ? (await r.text()).split(' ') : [null];   // "3.1.13" or "3.1.13 saved" (that page came from the saved set)
}

// ---- the sets ----
async function sets() {
  const out = [];
  for (const k of await caches.keys()) {
    if (!k.startsWith(SET)) continue;
    const c = await caches.open(k);
    out.push({ v: k.slice(SET.length), cache: c, done: !!(await c.match(DONE)) });
  }
  return out;
}
async function newestComplete() {
  let best = null;
  for (const s of await sets()) if (s.done && (!best || newer(s.v, best.v))) best = s;
  return best;
}

// Fetch every code file of version v into its set and the fonts and pictures once (in the background);
// then mark the set complete and drop older sets.
const filling = new Map();
function fill(v, waitMs = 0) {
  const later = new Promise((ok) => setTimeout(ok, waitMs));
  if (!filling.has(v)) filling.set(v, later.then(() => fillSet(v)).finally(() => filling.delete(v)));
  return filling.get(v);
}
async function fillSet(v) {
  const set = await caches.open(SET + v);
  if (await set.match(DONE)) return;
  const todo = CODE.filter((f) => keyOf(f) !== PAGE);
  for (let i = 0; i < todo.length; i += 6) {   // six at a time: gentle on a phone's connection
    await Promise.all(todo.slice(i, i + 6).map(async (f) => {
      const key = keyOf(f);
      if (await set.match(key)) return;
      const res = await fetch(fresh(new URL(f, self.location), v), { cache: 'no-cache' });
      if (!res.ok) throw new Error(f + ': ' + res.status);
      await set.put(key, res);
    }));
  }
  const extra = await caches.open(EXTRA);
  for (const f of STEADY) {
    const key = self.location.origin + keyOf(f);
    if (await extra.match(key)) continue;
    const old = await caches.match(key);   // saved before 3.1.13
    const res = old || await fetch(new URL(f, self.location), { cache: 'no-cache' });
    if (!res.ok) throw new Error(f + ': ' + res.status);
    await extra.put(key, res);
  }
  const page = await set.match(PAGE);
  if (!page || versionIn(await page.text()) !== v) throw new Error('page of another version');
  await set.put(DONE, new Response(v));
  // older sets and the copies from before 3.1.13 are not needed any more
  for (const s of await sets()) if (newer(v, s.v)) await caches.delete(SET + s.v);
  await caches.delete(OLD);
  await forgetClosedPages();
}
async function forgetClosedPages() {
  const open = new Set((await self.clients.matchAll({ includeUncontrolled: true })).map((c) => c.id));
  const extra = await caches.open(EXTRA);
  for (const r of await extra.keys()) {
    const id = new URL(r.url).pathname.slice(CLIENT.length);
    if (new URL(r.url).pathname.startsWith(CLIENT) && !open.has(id)) await extra.delete(r);
  }
}

// ---- the page ----
// network first; its version number says which set it belongs to
async function fetchPage(req) {
  const res = await fetch(fresh(req.url, Date.now()), { cache: 'no-cache' });
  if (!res.ok) return { res };
  const text = await res.text();
  const v = versionIn(text);
  const copy = () => new Response(text, { status: res.status, statusText: res.statusText, headers: res.headers });
  if (v) await (await caches.open(SET + v)).put(PAGE, copy()).catch(() => {});   // a full phone must not break the app
  return { res: copy(), v };
}

async function answerPage(e) {
  const id = e.resultingClientId;
  const network = fetchPage(e.request);
  // the rest of this version's set: after the start, so files the page asks for are not fetched twice
  e.waitUntil(network.then(({ v }) => v && fill(v, 20000)).catch(() => {}));   // no internet halfway: tried again next start
  const saved = await newestComplete();
  const savedPage = saved && await saved.cache.match(PAGE);
  if (!savedPage) {
    // nothing complete saved yet: the copy from before 3.1.13, if there is no network
    try {
      const got = await network;
      if (got.v) await remember(id, got.v);
      return askAgain(got.res);
    } catch (err) {
      const old = await caches.match(PAGE);
      if (old) return old;
      throw err;
    }
  }
  const slow = new Promise((ok) => setTimeout(() => ok(null), SLOW_MS));
  let got = null;
  try { got = await Promise.race([network, slow]); } catch (err) { got = null; }
  // the version is noted before the page is handed out: its first files are asked for right after
  if (got && got.res.ok && got.v) { await remember(id, got.v); return askAgain(got.res); }
  // no network, an error or a weak signal: the saved set, and its files come from it too
  await remember(id, saved.v + ' saved');
  return askAgain(savedPage);
}

// ---- the page's files ----
async function answerFile(e, key) {
  return askAgain(await fileOf(e, key));
}
async function fileOf(e, key) {
  const [v, how] = await versionOf(e.clientId);
  if (!v) return oneCopy(e, key);   // a page from before this service worker: as before 3.1.13
  const set = await caches.open(SET + v);
  const saved = await set.match(key);
  if (saved && how === 'saved') return saved;
  const network = fetch(fresh(e.request.url, v), { cache: 'no-cache' }).then(async (res) => {
    if (res.ok) await set.put(key, res.clone()).catch(() => {});
    return res;
  });
  e.waitUntil(network.catch(() => {}));   // a slow answer is still saved for next time
  if (!saved) {
    // not in this version's set yet: wait for the network, since another version's copy would mix the two
    try {
      const res = await network;
      if (res.ok) return res;
    } catch (err) { /* below */ }
    return (await caches.match(key)) || network;   // last resort; js/errors.js loads once more if they do not fit
  }
  const slow = new Promise((ok) => setTimeout(() => ok(saved), SLOW_MS));
  try {
    const res = await Promise.race([network, slow]);
    return res.ok ? res : saved;
  } catch (err) {
    return saved;
  }
}

// Keys, the PDF reader, links.json: one copy per file, network first (the way every file worked before 3.1.13)
async function oneCopy(e, key) {
  const extra = await caches.open(EXTRA);
  const saved = (await extra.match(key)) || (await caches.match(key));
  // "no-cache" asks GitHub whether the file changed, instead of trusting the browser's 10-minute copy
  const network = fetch(e.request, { cache: 'no-cache' }).then(async (res) => {
    if (res.ok) await extra.put(key, res.clone()).catch(() => {});
    return res;
  });
  e.waitUntil(network.catch(() => {}));
  if (!saved) return network;
  const slow = new Promise((ok) => setTimeout(() => ok(saved), SLOW_MS));
  try {
    const res = await Promise.race([network, slow]);
    return res.ok ? res : saved;
  } catch (err) {
    return saved;
  }
}

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    // the newest page and every file of its version, before this service worker takes over
    const { v } = await fetchPage(new Request(self.registration.scope));
    if (!v) throw new Error('no version in the page');
    await fill(v);
    await (await caches.open(EXTRA)).put(LAST, new Response(v));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    // only our own copies: the piano sounds (pc-grand-v1) belong to the page
    if (await newestComplete()) await caches.delete(OLD);
    await self.clients.claim();
  })());
});

// the page says which version it runs (for pages opened before this service worker took over)
self.addEventListener('message', (e) => {
  const v = e.data && e.data.pcVersion;
  if (!v || !e.source) return;
  e.waitUntil((async () => {
    const extra = await caches.open(EXTRA);
    const known = await extra.match(CLIENT + e.source.id);
    if (!known || (await known.text()).split(' ')[0] !== String(v)) await extra.put(CLIENT + e.source.id, new Response(String(v)));
  })());
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin || req.headers.has('range')) return;
  // saved by the page itself (piano), or far too big (the separation model)
  if (/\/piano\/|\/voc_ft\.part/.test(url.pathname)) return;
  const key = keyOf(url);
  if (req.mode === 'navigate') e.respondWith(key === PAGE ? answerPage(e) : oneCopy(e, url.origin + key));
  else e.respondWith(IN_SET.has(key) ? answerFile(e, key) : oneCopy(e, url.origin + key));
});
