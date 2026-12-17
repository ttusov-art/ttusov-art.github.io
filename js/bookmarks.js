// Bookmarks (a passage with its loop and zoom) and practice lists, as this device remembers them. No page access.
// A bookmark: { id, uid or libId: its song, song, name, a, b: end of the loop or null, pe: end of the phrase when b is null, win }
// A practice list: { id, name, def: repeats, gap: pause in s, items: [{ id: of the bookmark, rep: own repeats or null }] }
import { S, app } from './state.js';

function recall(key, empty) {
  try {
    const v = JSON.parse(localStorage.getItem(key));
    return v && Array.isArray(v) === Array.isArray(empty) ? v : empty;
  } catch (e) {
    return empty;
  }
}
// true = stored
function store(key, value) {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch (e) {
    return false;
  }
}

// ----- bookmarks -----
let changed = () => {};
export function onBookmarksChanged(fn) {
  changed = fn;
}
export const bookmarks = () => recall('pc-bookmarks', []);
export function saveBookmarks(list) {
  const ok = store('pc-bookmarks', JSON.stringify(list));
  changed();
  return ok;
}
// changes one bookmark in the stored list (read again, so nothing that was saved meanwhile is lost)
export function changeBookmark(id, change) {
  const list = bookmarks(),
    bm = list.find((x) => x.id === id);
  if (!bm) return false;
  change(bm);
  return saveBookmarks(list);
}
// songs from a share file have a uid that stays the same after an update; others go by their number in the library
export const isSongOf = (bm, song) => (bm.uid ? song.uid === bm.uid : song.id === bm.libId);
export const isHere = (bm) => !!S.cur && S.cur.libId != null && isSongOf(bm, { uid: S.curUid || '', id: S.cur.libId });
export const bookmarksHere = () =>
  bookmarks()
    .filter(isHere)
    .sort((x, y) => x.a - y.a);
// the bookmarks of the part you are in, with their songs, by song and time: [{ bm, s: song }]. songs: from libMeta()
export function bookmarksOfPart(songs) {
  return bookmarks()
    .map((bm) => ({ bm, s: songs.findLast((s) => isSongOf(bm, s)) }))
    .filter((x) => x.s && app.partOf(x.s) === S.part)
    .sort((p, q) => (p.s.name + '').localeCompare(q.s.name + '') || p.bm.a - q.bm.a);
}
// a bookmark without a loop plays its phrase: up to where the next lyric line starts
export function phraseEnd(a, lyrics, dur) {
  const T = (lyrics || [])
    .filter((l) => l.t != null)
    .map((l) => l.t)
    .sort((x, y) => x - y);
  let k = T.findLastIndex((t) => t <= a + 0.3);
  if (k < 0 || a - T[k] > 4) {
    // between two lines: the next one, if it starts soon
    const next = T.findIndex((t) => t > a + 0.3);
    if (next >= 0 && T[next] - a < 6) k = next;
  }
  const lineAfter = (n) => (k >= 0 && k + n < T.length ? T[k + n] : a + 15);
  let end = lineAfter(1);
  if (end - a < 3) end = k + 2 < T.length ? T[k + 2] : a + 15; // too short to practise: one line more
  end = Math.min(end, a + 40, dur || 1e9);
  return Math.round(Math.max(a + 3, end) * 10) / 10;
}
export const endOf = (bm) => (bm.b != null ? bm.b : bm.pe != null ? bm.pe : bm.a + 15);

// ----- practice lists -----
export const practiceLists = () => recall('pc-prac-lists', []);
export const savePracticeLists = (lists) => store('pc-prac-lists', JSON.stringify(lists));
export function currentListId() {
  try {
    return localStorage.getItem('pc-prac-cur') || '';
  } catch (e) {
    return '';
  }
}
export const setCurrentList = (id) => store('pc-prac-cur', id);
export const gapOf = (list) => (list && list.gap != null ? list.gap : 2);

// where a playthrough of a list was stopped, kept for two weeks: { listId, ids, reps, i, at }
export function practiceProgress() {
  const p = recall('pc-prac-progress', {});
  return p.at && Date.now() - p.at < 14 * 864e5 ? p : null;
}
export const saveProgress = (p) => store('pc-prac-progress', JSON.stringify({ ...p, at: Date.now() }));
export function forgetProgress() {
  try {
    localStorage.removeItem('pc-prac-progress');
  } catch (e) {}
}

// ----- how long practising takes, in seconds, at the speed chosen now -----
const SONG_CHANGE = 3; // opening another song
// each repeat plays the lead-in and the passage
export const repeatTime = (bm, times) => (times * (endOf(bm) - bm.a + (S.loop.lead || 0))) / (S.rate || 1);
export function practiceTime(items, gap) {
  return items.reduce((t, { bm, rep }, k) => {
    const before = items[k - 1],
      otherSong = before && (before.bm.uid || before.bm.libId) !== (bm.uid || bm.libId);
    return t + repeatTime(bm, rep) + (before ? gap : 0) + (otherSong ? SONG_CHANGE : 0);
  }, 0);
}
