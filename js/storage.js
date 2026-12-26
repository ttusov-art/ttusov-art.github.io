// The song library on this device (IndexedDB "part-coach"): the only file that reads or writes it.
// songs: one record per song, with its audio, pitch line, lyrics and backings; files: the separation model.
// A light copy of the list (names, no audio) is kept in memory and in localStorage, so menus open at once.
// Never rename a store or a field without a migration: phones out there hold songs in this format.

let closed = false; // true while everything is being deleted: nothing may open the library again
let onRefreshed = () => {}; // told when the saved list was wrong and has been read again

function libDb() {
  return new Promise((res, rej) => {
    try {
      if (closed) throw new Error('removing all data');
      const r = indexedDB.open('part-coach', 1);
      r.onupgradeneeded = () => {
        const db = r.result;
        if (!db.objectStoreNames.contains('songs'))
          db.createObjectStore('songs', { keyPath: 'id', autoIncrement: true });
        if (!db.objectStoreNames.contains('files')) db.createObjectStore('files');
      };
      r.onsuccess = () => {
        const db = r.result;
        db.onversionchange = () => db.close(); // lets go when the library is being deleted
        res(db);
      };
      r.onerror = () => rej(r.error);
    } catch (e) {
      rej(e);
    }
  });
}
async function idbDo(store, mode, fn) {
  const db = await libDb();
  return await new Promise((res, rej) => {
    const tx = db.transaction(store, mode),
      st = tx.objectStore(store);
    let out;
    const q = fn(st);
    if (q)
      q.onsuccess = () => {
        out = q.result;
      };
    tx.oncomplete = () => res(out);
    tx.onerror = () => rej(tx.error);
    tx.onabort = () => rej(tx.error || new Error('storage full'));
  });
}
export const libList = () => idbDo('songs', 'readonly', (st) => st.getAll()).catch(() => []); // only the tests use it
export const libGet = (id) => idbDo('songs', 'readonly', (st) => st.get(id));
// a light list of the songs: reads one song at a time and keeps only what checks need (no audio, no pitch lines), so phones with big libraries don't run out of memory
let lightP = null,
  lightAt = 0,
  lightGen = -1;
// several checks at once share one read. Fails when the library cannot be read, also halfway: a short or empty list
// would look as if songs were gone, and end up in a share file or a backup (3.16.1). Only for showing songs: libMeta()
export function libListLight() {
  if (!lightP || lightGen !== libWriteGen || Date.now() - lightAt > 3000) {
    lightGen = libWriteGen;
    lightAt = Date.now();
    const p = (lightP = libListLightRead());
    p.catch(() => {
      if (lightP === p) lightP = null; // the next one tries again; whoever asked for the list gets the error
    });
  }
  return lightP.then((l) => l.map((x) => ({ ...x })));
}
async function libListLightRead() {
  const db = await libDb();
  return await new Promise((res, rej) => {
    const out = [],
      tx = db.transaction('songs', 'readonly');
    const rq = tx.objectStore('songs').openCursor();
    rq.onsuccess = () => {
      const c = rq.result;
      if (!c) return;
      const x = c.value;
      out.push({
        light: true,
        id: x.id,
        uid: x.uid,
        part: x.part,
        name: x.name,
        created: x.created,
        updated: x.updated,
        ord: x.ord,
        dur: x.dur,
        sr: x.sr,
        hop: x.hop,
        t0: x.t0,
        delBacks: x.delBacks,
        backs: backsOf(x).map((b) => ({ name: b.name, sep: b.sep, blob: { size: b.blob ? b.blob.size : 0 } })),
        pcm: x.pcm ? { byteLength: x.pcm.byteLength || 0 } : null,
        base: x.base ? { updated: x.base.updated } : null,
      });
      c.continue();
    };
    tx.oncomplete = () => res(out);
    const failed = () => rej(new Error('the songs on this device could not be read'));
    tx.onerror = failed;
    tx.onabort = failed;
  });
}
export const newUid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
// a light copy of the library (names and details, no audio) kept in memory, so menus and lists open at once
let libMetaCache = null,
  libMetaP = null,
  libMetaGen = 0;
const metaOf = (x) => ({
  id: x.id,
  uid: x.uid,
  name: x.name,
  part: x.part,
  dur: x.dur,
  created: x.created,
  updated: x.updated,
  ord: x.ord,
  nb: backsOf(x).length,
});
// the light copy is also kept in localStorage, so opening the app does not have to read every song's audio just to list the names;
// written right away: an app closed a moment later must not start with an old list
function metaKeep() {
  try {
    if (libMetaCache) localStorage.setItem('pc-libmeta2', JSON.stringify(libMetaCache));
  } catch (e) {
    // storage full: better no list than an old one, then the next start reads the library itself
    try {
      localStorage.removeItem('pc-libmeta2');
    } catch (x) {} // no storage at all, so no old list either
  }
}
function metaFromStore() {
  try {
    const m = JSON.parse(localStorage.getItem('pc-libmeta2') || 'null');
    return Array.isArray(m) ? m : null;
  } catch (e) {
    return null;
  }
}
// for showing songs: an empty list when the library cannot be read, never kept; libUnreadable() tells the difference
let unreadable = false;
export const libUnreadable = () => unreadable;
export function libMeta() {
  if (libMetaCache) return Promise.resolve(libMetaCache);
  if (!libMetaP && libMeta.first !== false) {
    libMeta.first = false;
    const m = metaFromStore();
    if (m) {
      libMetaCache = m;
      const gen = libMetaGen; // check quietly (keys only, no audio) that the saved list still matches the library
      idbDo('songs', 'readonly', (st) => st.getAllKeys())
        .then((keys) => {
          if (gen !== libMetaGen || !libMetaCache) return;
          const a = keys.map(String).sort().join(','),
            b = libMetaCache
              .map((x) => String(x.id))
              .sort()
              .join(',');
          if (a !== b) {
            metaChanged();
            libMeta().then(() => onRefreshed());
          }
        })
        .catch(() => {}); // only an extra check: the saved list stays, and opening a song says what is wrong
      return Promise.resolve(libMetaCache);
    }
  }
  if (!libMetaP) {
    const gen = libMetaGen;
    libMetaP = libListLight().then(
      (l) => {
        const m = l.map(metaOf);
        unreadable = false;
        if (gen === libMetaGen) {
          libMetaCache = m;
          metaKeep();
        }
        libMetaP = null;
        return m;
      },
      () => {
        unreadable = true;
        libMetaP = null;
        return [];
      },
    );
  }
  return libMetaP;
}
// the light copy can no longer be trusted: read it again quietly
export function metaChanged() {
  libMetaGen++;
  libMetaCache = null;
  libMetaP = null;
  clearTimeout(metaChanged.t);
  metaChanged.t = setTimeout(() => libMeta(), 400);
}
function metaSaved(rec, id) {
  if (!libMetaCache || id == null) {
    metaChanged();
    return;
  }
  libMetaGen++;
  const m = metaOf({ ...rec, id }),
    i = libMetaCache.findIndex((x) => x.id === id);
  if (i >= 0) libMetaCache[i] = m;
  else libMetaCache.push(m);
  metaKeep();
}
let libWriteGen = 0;
export const libPutRaw = (rec) =>
  idbDo('songs', 'readwrite', (st) => st.put(rec)).then((r) => {
    libWriteGen++;
    metaSaved(rec, rec.id != null ? rec.id : r);
    return r;
  });
// song order per part: songs you put in order have ord 0,1,2…; songs never ordered (new ones) come first, newest first
const songKey = (x) => (x.ord != null ? x.ord : -(x.created || 0) / 1000);
export const sortSongs = (a) => a.sort((x, y) => songKey(x) - songKey(y) || (y.created || 0) - (x.created || 0));
// (saved without a new "updated" date: the order is not a change to the song itself)
export async function saveSongOrder(list) {
  for (let k = 0; k < list.length; k++) {
    const x = list[k];
    if (x.ord === k) continue;
    x.ord = k;
    await libChange(x.id, (s) => {
      s.ord = k;
    });
  }
}
export const libPut = (rec) => {
  if (!rec.uid) rec.uid = newUid();
  rec.updated = Date.now();
  return libPutRaw(rec);
};
export const libDel = (id) =>
  idbDo('songs', 'readwrite', (st) => st.delete(id)).then((r) => {
    libWriteGen++;
    if (libMetaCache) {
      libMetaGen++;
      libMetaCache = libMetaCache.filter((x) => x.id !== id);
      metaKeep();
    } else metaChanged();
    return r;
  });
export function backsOf(s) {
  if (!s) return [];
  if (Array.isArray(s.backs)) return s.backs;
  if (s.backBlob) return [{ name: s.backName || 'Backing', blob: s.backBlob }];
  return [];
}
const setBacks = (s, backs, sel) => {
  s.backs = backs;
  s.backSel = sel;
  delete s.backBlob;
  delete s.backName;
};
export const libSetBacks = (id, backs, sel) => libChange(id, (s) => setBacks(s, backs, sel), { edit: true });
export async function libAddBacking(id, name, blob, sep) {
  let out = null;
  await libChange(
    id,
    (s) => {
      const backs = backsOf(s).slice();
      let i = backs.findIndex((b) => !b.sep && !sep && b.name === name);
      if (i < 0) i = backs.length;
      backs[i] = { name, blob, sep: !!sep };
      setBacks(s, backs, i);
      out = { backs, sel: i };
    },
    { edit: true },
  );
  return out;
}
// Every change of a saved song goes through here: one after another, each on a freshly read copy. Reading a song, changing it
// and writing it back by hand would undo whatever else was saved in between.
// change(song) changes the copy (at once, no await inside); edit: true = a change members should get (a new "updated" date)
let changes = Promise.resolve();
export function libChange(id, change, { edit = false } = {}) {
  const run = changes.then(async () => {
    const s = await libGet(id);
    if (!s) return;
    change(s);
    await (edit ? libPut(s) : libPutRaw(s));
  });
  changes = run.catch(() => {}); // only so the next change still runs; the caller gets the error from run
  return run;
}
// quiet: true = something the app found by itself, not an edit: the song keeps its "updated" date
export const libUpdate = (id, patch, { quiet = false } = {}) =>
  libChange(id, (s) => Object.assign(s, patch), { edit: !quiet });
export const fileGet = (k) => idbDo('files', 'readonly', (st) => st.get(k)).catch(() => null); // like a file that is not there: it is downloaded again
export const filePut = (k, v) => idbDo('files', 'readwrite', (st) => st.put(v, k)); // fails when the storage is full

// the light list if it is in memory already, else null (does not wait)
export function metaNow() {
  return libMetaCache;
}
export function onListRefreshed(run) {
  onRefreshed = run;
}
// Remove all data: first close (nothing opens or saves any more), then delete.
export function closeLibrary() {
  closed = true;
}
// true: deleted; 'blocked': still in use somewhere; false: failed
export function deleteLibrary() {
  return new Promise((res) => {
    try {
      const q = indexedDB.deleteDatabase('part-coach');
      q.onsuccess = () => res(true);
      q.onerror = () => res(false);
      q.onblocked = () => setTimeout(() => res('blocked'), 3000);
    } catch (e) {
      res(false);
    }
  });
}
