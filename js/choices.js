// What this device remembers about songs and sharing: which parts are the moderator's own, deleted and left-out songs,
// deleted backings, the names and links of share files. Only lists in localStorage; the songs are in js/storage.js.
import { S, $, partOf } from './state.js';
import { backsOf } from './storage.js';
import { sugKey } from './inbox.js';
import { readJSON, saveJSON } from './prefs.js';

export function ownerParts() {
  try {
    return JSON.parse(localStorage.getItem('pc-owner-parts') || '[]');
  } catch (e) {
    return [];
  }
}
export function isOwnerPart(part) {
  return !!sugKey() || ownerParts().includes(part);
}
// backings you deleted on this device: updates bring them back only when "Restore deleted backings" is on
export function delSongs() {
  try {
    return JSON.parse(localStorage.getItem('pc-del-songs') || '[]');
  } catch (e) {
    return [];
  }
}
export function setDelSongs(l) {
  try {
    localStorage.setItem('pc-del-songs', JSON.stringify(l));
  } catch (e) {}
}
export function forgetSong(s) {
  if (s && s.uid && !isOwnerPart(S.part)) {
    const l = delSongs();
    if (!l.includes(s.uid)) {
      l.push(s.uid);
      setDelSongs(l);
    }
  }
}
// songs from a share link that you chose not to download (kept as a list, so you can fetch them later in the Songs tab)
export function skipGet() {
  try {
    return JSON.parse(localStorage.getItem('pc-skip-songs') || '{}') || {};
  } catch (e) {
    return {};
  }
}
export function skipSave(o) {
  try {
    localStorage.setItem('pc-skip-songs', JSON.stringify(o));
  } catch (e) {}
}
export const isSkipped = (uid) => !!skipGet()[uid];
export function songBytes(z, m, cur) {
  let n = 0;
  const samePcm = cur && cur.pcm && cur.sr === m.sr && Math.abs((cur.dur || 0) - (m.dur || 0)) < 0.01;
  if (!samePcm) n += z.size(m.files.pcm) || 0;
  for (const f of [m.files.contour, m.files.contourOrig, m.files.tt]) if (f) n += z.size(f) || 0;
  for (const b of m.backs || []) n += z.size(b.file) || 0;
  return n;
}
export const skipDeleted = (m, man) =>
  !restoreBacks() && !!man.part && !isOwnerPart(man.part) && delSongs().includes(m.uid);
// songs that came from this part's link and are not in its share file any more; not the ones you chose to keep
export const keepSongs = () => readJSON('pc-keep-songs', []);
export const setKeepSongs = (l) => saveJSON('pc-keep-songs', l, 'which old songs you keep');
export function oldSongs(man, local) {
  if (!man.part || !(man.songs || []).length || isOwnerPart(man.part)) return [];
  const shared = new Set(man.songs.map((m) => m.uid)),
    keep = new Set(keepSongs());
  // base = the shared version, so only songs from a link have it; your own songs never do
  return local.filter((x) => x.base && x.uid && partOf(x) === man.part && !shared.has(x.uid) && !keep.has(x.uid));
}
export function restoreBacks() {
  try {
    return localStorage.getItem('pc-restore-backs') !== '0';
  } catch (e) {
    return true;
  }
}
export const wasDeleted = (c, b) =>
  !!c &&
  (c.delBacks || []).some(
    (d) => d.name === b.name && !!d.sep === !!b.sep && (d.size == null || b.size == null || d.size === b.size),
  );
// with restoring on, a song is refreshed when the share has a backing this device doesn't (also ones deleted before deletions were remembered); never on the moderator's own device
const sameBack = (o, b) =>
  o.name === b.name && !!o.sep === !!b.sep && (b.size == null || !o.blob || o.blob.size === b.size);
export const wantsBacksBack = (c, m) =>
  !!c &&
  restoreBacks() &&
  !isOwnerPart(partOf(c)) &&
  ((c.delBacks || []).length > 0 || (!!m && (m.backs || []).some((b) => !backsOf(c).some((o) => sameBack(o, b)))));
export function memberBase(c, part) {
  return c && c.base && part && !isOwnerPart(part) ? c.base : null;
}
// names and Dropbox links of the share files
export function shareNames() {
  try {
    return JSON.parse(localStorage.getItem('pc-sharenames') || '{}') || {};
  } catch (e) {
    return {};
  }
}
export function shareFileName() {
  const n = String(shareNames()[S.part] || '')
    .replace(/[\\/:*?"<>|]/g, '')
    .trim();
  return (n || 'Part Coach - ' + S.part).replace(/\.zip$/i, '') + '.zip';
}
export function saveShareName() {
  const L = shareNames(),
    v = $('#shareName')
      .value.replace(/[\\/:*?"<>|]/g, '')
      .trim()
      .replace(/\.zip$/i, '');
  if (v && v !== 'Part Coach - ' + S.part) L[S.part] = v;
  else delete L[S.part];
  try {
    localStorage.setItem('pc-sharenames', JSON.stringify(L));
  } catch (e) {}
  $('#shareFile').textContent = shareFileName();
}
export function shareLinks() {
  try {
    return JSON.parse(localStorage.getItem('pc-sharelinks') || '{}') || {};
  } catch (e) {
    return {};
  }
}
