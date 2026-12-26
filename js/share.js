// Share links: addresses, downloading from Dropbox, and which links this device follows.
import { saveJSON } from './prefs.js';

// the address the file itself can be downloaded from; throws with the reason when a link can't work
export function directUrl(u) {
  let x;
  try {
    x = new URL(String(u).trim());
  } catch (e) {
    throw new Error('that does not look like a link');
  }
  const h = x.hostname.toLowerCase();
  if (/(^|\.)(drive|docs)\.google\.com$/.test(h) || h.endsWith('googleusercontent.com'))
    throw new Error(
      'Google Drive does not let the app download files. Upload the backup to Dropbox and use that link instead',
    );
  if (/(^|\.)dropbox\.com$/.test(h)) {
    if (/^\/(scl\/fo|sh)\//.test(x.pathname))
      throw new Error('this is a link to a folder. Share the backup file itself');
    x.hostname = 'dl.dropboxusercontent.com';
    x.searchParams.delete('raw');
    x.searchParams.set('dl', '1');
  }
  return x.href;
}
// download a whole file; ask(bytes) may say no (then null comes back)
export async function fetchBlob(url, onProg, ask) {
  let r;
  try {
    r = await fetch(url);
  } catch (e) {
    throw new Error(
      'the download was blocked. Check that it is a Dropbox link to the file and that anyone with the link can view it',
    );
  }
  if (!r.ok) throw new Error('the download failed (error ' + r.status + '). Check that the link still works');
  const total = +r.headers.get('content-length') || 0;
  if (ask && !(await ask(total))) {
    try {
      r.body && r.body.cancel();
    } catch (e) {} // nothing was read yet, so nothing is lost
    return null;
  }
  if (!r.body) return await r.blob();
  const rd = r.body.getReader(),
    parts = [];
  let got = 0;
  for (;;) {
    const { done, value } = await rd.read();
    if (done) break;
    parts.push(value);
    got += value.length;
    onProg(got, total);
  }
  return new Blob(parts, { type: 'application/zip' });
}
// read a shared zip in pieces (HTTP range requests), so only what is needed is downloaded; null if the server can't do that
export async function remoteFile(url) {
  let size = 0;
  try {
    const h = await fetch(url, { method: 'HEAD', cache: 'no-store' });
    if (h.ok) size = +h.headers.get('content-length') || 0;
  } catch (e) {} // some servers refuse HEAD: asked in another way below
  if (!size) {
    try {
      const ac = new AbortController(),
        r = await fetch(url, { signal: ac.signal, cache: 'no-store' });
      size = +r.headers.get('content-length') || 0;
      ac.abort();
    } catch (e) {} // size unknown: the whole file is downloaded instead
  }
  if (!size || size < 22) return null;
  const stats = { bytes: 0 },
    cache = [];
  const get = async (a, b) => {
    const r = await fetch(url, { headers: { Range: 'bytes=' + a + '-' + (b - 1) }, cache: 'no-store' });
    if (r.status !== 206) {
      try {
        r.body && r.body.cancel();
      } catch (e) {} // nothing was read yet
      return null;
    }
    const buf = await r.arrayBuffer();
    stats.bytes += buf.byteLength;
    return buf;
  };
  const fromCache = (a, b) => {
    for (const c of cache) if (a >= c.a && b <= c.b) return c.buf.slice(a - c.a, b - c.a);
    return null;
  };
  // the end of the zip (its table of contents) in one request; also tells us whether partial downloads work
  try {
    const a = Math.max(0, size - 66000),
      buf = await get(a, size);
    if (!buf) return null;
    cache.push({ a, b: size, buf });
  } catch (e) {
    return null;
  }
  const rd = async (a, b) => {
    if (b <= a) return new ArrayBuffer(0);
    const hit = fromCache(a, b);
    if (hit) return hit;
    const buf = await get(a, b);
    if (!buf) throw new Error('the server stopped allowing partial downloads');
    return buf;
  };
  const prefetch = async (a, b) => {
    b = Math.min(b, size);
    if (fromCache(a, b)) return;
    if (b - a > 8e6) return;
    const buf = await get(a, b);
    if (buf) {
      cache.push({ a, b, buf });
      if (cache.length > 6) cache.splice(1, 1);
    }
  };
  const mk = (a, b) => ({
    size: b - a,
    arrayBuffer: () => rd(a, b),
    text: async () => new TextDecoder().decode(await rd(a, b)),
    slice: (x, y) => {
      x = Math.max(0, x || 0);
      y = y == null ? b - a : Math.min(y, b - a);
      return mk(a + x, a + Math.max(x, y));
    },
  });
  const f = mk(0, size);
  f.name = 'the shared library';
  f.stats = stats;
  f.prefetch = prefetch;
  return f;
}
// the links this device follows: [{url, part, slug, saved}]
export function getShared() {
  let v = null;
  try {
    v = JSON.parse(localStorage.getItem('pc-shared') || 'null');
  } catch (e) {} // unreadable counts as no links
  if (!v) return [];
  return Array.isArray(v) ? v : [v];
}
export function setShared(url, part, slug) {
  const list = getShared().filter((x) => x.url !== url && !(part && x.part === part) && !(slug && x.slug === slug));
  list.push({ url, part: part || null, slug: slug || null, saved: Date.now() });
  saveJSON('pc-shared', list, 'the link to your songs');
}
export function shareUrlFor(link) {
  return location.origin + location.pathname + '?lib=' + encodeURIComponent(link.trim());
}
// short links: ?alto-1 is looked up in links.json next to index.html
export const slugOf = (n) =>
  String(n || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'songs';
const appBase = () => location.origin + location.pathname;
export const shortUrlFor = (part) => appBase() + '?' + slugOf(part);
