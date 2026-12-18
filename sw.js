// Service worker: lets Part Coach open without internet.
//
// How it works: every file is asked for from the network first, so an update always arrives. The copy saved on
// the phone is used only when there is no internet, the site answers with an error, or the answer takes too long.
// Songs are not stored here: they live in the app's own library (IndexedDB).

const CACHE = 'pc-app-v1';       // change the number to throw the saved copies away
const SLOW_MS = 4000;            // weak signal: after this long, use the saved copy

// Everything the app needs to start and play (tests/test_offline.py checks this list against index.html).
// later: pdf.min.js and pdf.worker.min.js (1.4 MB) are saved on first use, not here; add them if members need PDF import offline
const APP_FILES = [
  './',
  'js/beat.js',
  'js/bookmarks.js',
  'js/choices.js',
  'js/errors.js',
  'js/inbox.js',
  'js/judge.js',
  'js/mic.js',
  'js/prefs.js',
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
  'js/lib/lyric-sheet.js',
  'js/lib/music.js',
  'js/lib/onsets.js',
  'js/lib/pdf-table.js',
  'js/lib/pitch.js',
  'js/lib/ranges.js',
  'js/lib/stretch.js',
  'js/lib/version.js',
  'js/lib/warmup.js',
  'js/lib/wav.js',
  'js/lib/zip.js',
  'js/ui/approver-request.js',
  'js/ui/approver.js',
  'js/ui/beat-editor.js',
  'js/ui/bookmarks.js',
  'js/ui/calibration.js',
  'js/ui/checkup-report.js',
  'js/ui/checkup.js',
  'js/ui/colors.js',
  'js/ui/delays.js',
  'js/ui/edits.js',
  'js/ui/flick.js',
  'js/ui/graph-keys.js',
  'js/ui/graph-tiles.js',
  'js/ui/graph-touch.js',
  'js/ui/graph.js',
  'js/ui/guide-tone.js',
  'js/ui/jump-menu.js',
  'js/ui/key-column.js',
  'js/ui/key-view.js',
  'js/ui/last-run.js',
  'js/ui/library.js',
  'js/ui/open-song.js',
  'js/ui/setup-guide.js',
  'js/ui/separate.js',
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
  'js/ui/note-editor.js',
  'js/ui/overview.js',
  'js/ui/own-edits.js',
  'js/ui/piano-intervals.js',
  'js/ui/piano-loop.js',
  'js/ui/piano.js',
  'js/ui/player.js',
  'js/ui/practice-lists.js',
  'js/ui/practice.js',
  'js/ui/playlist.js',
  'js/ui/repeats.js',
  'js/ui/reports.js',
  'js/ui/review.js',
  'js/ui/share-file.js',
  'js/ui/share-links.js',
  'js/ui/sheet-loop.js',
  'js/ui/sheet-pdf.js',
  'js/ui/sheet-shapes.js',
  'js/ui/sheet.js',
  'js/ui/speed.js',
  'js/ui/suggest.js',
  'js/ui/takes.js',
  'js/ui/unpublished.js',
  'js/ui/updates.js',
  'js/ui/warmup.js',
  'css/piano.css',
  'css/sheet.css',
  'manifest.webmanifest',
  'icon.svg',
  'icon-192.png',
  'icon-512.png',
  'icon-paused-192.png',
  'icon-paused-512.png',
  'favicon-32.png',
  'lib/lame.min.js',
  'fonts/fonts.css',
  'fonts/atkinson.css',
  'fonts/atkinson-hyperlegible-latin-400-normal.woff2',
  'fonts/atkinson-hyperlegible-latin-700-normal.woff2',
  'fonts/atkinson-hyperlegible-latin-ext-400-normal.woff2',
  'fonts/atkinson-hyperlegible-latin-ext-700-normal.woff2',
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

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(APP_FILES.map((f) => new Request(f, { cache: 'no-cache' })));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    // only our own old copies: the piano sounds (pc-grand-v1) belong to the page
    const old = (await caches.keys()).filter((k) => k.startsWith('pc-app-') && k !== CACHE);
    await Promise.all(old.map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

// One saved copy per file: "?tenor" and "index.html" are the same page as "./".
function cacheKey(url) {
  return url.origin + url.pathname.replace(/index\.html$/, '');
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin || req.headers.has('range')) return;
  // saved by the page itself (piano), or far too big (the separation model)
  if (/\/piano\/|\/voc_ft\.part/.test(url.pathname)) return;
  e.respondWith(answer(e, req, cacheKey(url)));
});

async function answer(event, req, key) {
  const cache = await caches.open(CACHE);
  const saved = await cache.match(key);
  // "no-cache" asks GitHub whether the file changed, instead of trusting the browser's 10-minute copy
  const network = fetch(req, { cache: 'no-cache' }).then(async (res) => {
    if (res.ok) await cache.put(key, res.clone()).catch(() => {});   // a full phone must not break the app
    return res;
  });
  event.waitUntil(network.catch(() => {}));   // a slow answer is still saved for next time
  if (!saved) return network;
  const slow = new Promise((done) => setTimeout(() => done(saved), SLOW_MS));
  try {
    const res = await Promise.race([network, slow]);
    return res.ok ? res : saved;
  } catch (err) {
    return saved;
  }
}
