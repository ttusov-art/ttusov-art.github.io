// Bookmarks on the screen: making, opening, renaming and deleting one, its row in a menu, and the number on the ribbon.
import { S, $ } from '../state.js';
import { curSongName, openLibSong } from './open-song.js';
import { bookmarks, bookmarksHere, changeBookmark, isHere, isSongOf } from '../bookmarks.js';
import { onBookmarksChanged, phraseEnd, saveBookmarks } from '../bookmarks.js';
import { esc, fmtT } from '../lib/format.js';
import { curT } from '../beat.js';
import { newSugId } from '../inbox.js';
import { libGet, libMeta } from '../storage.js';
import { dlg, setStatus } from './messages.js';
import { stop, updateTime } from './player.js';
import { isWholeLoop, loopActive, updateLoopUI } from './loop.js';
import { stopPractice } from './practice.js';
import { keepRate } from './speed.js';
import { draw } from './graph.js';
import { lyricIndexAt, nextTimedAfter } from './lyric-editor.js';

const span = (bm) => fmtT(bm.a) + (bm.b != null ? '–' + fmtT(bm.b) : '');

// the name proposed for a place: the lyric line there, or the one that comes soon
function nameAt(a) {
  const i = lyricIndexAt(a + 0.3),
    next = S.lyrics[nextTimedAfter(i)];
  let line = S.lyrics[i];
  if ((!line || a - line.t > 4) && next && next.t - a < 6) line = next;
  const text = line && line.text ? line.text.trim() : '';
  if (!text) return 'From ' + fmtT(a);
  return text.length > 26 ? text.slice(0, 25).trim() + '…' : text;
}
// asks for the name; it is selected, so typing replaces it and Enter saves. Gives { button, name }
async function askName(title, bm, buttons) {
  const r = await dlg({
    title,
    html:
      `<p class="kv-sub">${esc(bm.song || '')} · ${esc(span(bm))}</p>` +
      '<input id="bmNameIn" type="text" maxlength="40" class="bm-in" aria-label="Bookmark name">',
    buttons: [...buttons, { label: 'Cancel', value: null }],
    onOpen: (body) => {
      const input = body.querySelector('#bmNameIn');
      input.value = bm.name;
      input.focus();
      input.select();
      input.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter') return;
        e.preventDefault();
        $('#dlgBtns button.primary').click();
      });
    },
  });
  return { button: r.value, name: r.body.querySelector('#bmNameIn').value.trim() };
}
// the loop as it is, or the place you are at
export async function addBookmark() {
  if (!S.cur || S.cur.libId == null) {
    setStatus('Open a song from your library first, then bookmark a passage.', true);
    return;
  }
  const rec = await libGet(S.cur.libId),
    loop = loopActive(),
    a = loop ? S.loop.a : Math.max(0, Math.round(curT() * 10) / 10);
  const bm = {
    id: newSugId(),
    uid: (rec && rec.uid) || '',
    libId: S.cur.libId,
    song: curSongName(),
    name: nameAt(a),
    a,
    b: loop ? S.loop.b : null,
    created: Date.now(),
  };
  if (!loop) bm.pe = phraseEnd(a, S.lyrics, S.dur);
  const r = await askName('New bookmark', bm, [{ label: 'Save bookmark', value: 'save', primary: true }]);
  if (r.button !== 'save') {
    setStatus('No bookmark made.');
    return;
  }
  if (r.name) bm.name = r.name;
  if (!saveBookmarks([...bookmarks(), bm])) return; // prefs.js has said so
  setStatus('★ Bookmarked “' + bm.name + '” (' + span(bm) + '). Open it from Bookmarks.');
}
async function openBookmark(bm) {
  stopPractice(true);
  if (S.playing) stop();
  const rate = S.rate || 1;
  if (!isHere(bm)) {
    const song = (await libMeta()).find((s) => isSongOf(bm, s));
    if (!song) {
      setStatus('The song of this bookmark is not on this phone any more.', true);
      return;
    }
    if (!(await openLibSong(song.id))) return;
  }
  if (bm.b != null) setPracticeLoop(bm.a, bm.b);
  else if (!isWholeLoop()) clearLoop(); // else Play would jump back to the other loop
  S.pos = Math.min(S.dur, bm.a);
  updateTime();
  draw();
  await keepRate(rate);
  setStatus('★ ' + bm.name + ' (' + span(bm) + '). Press Play.');
  window.scrollTo({ top: 0, behavior: 'smooth' });
}
export function setPracticeLoop(a, b) {
  S.loop.a = a;
  S.loop.b = b;
  S.loop.on = true;
  $('#loopOn').checked = true;
  S.passes = [];
  S.tPasses = [];
  S.ghost = [];
  updateLoopUI();
}
function clearLoop() {
  S.loop.a = S.loop.b = null;
  S.loop.on = false;
  $('#loopOn').checked = false;
  updateLoopUI();
}
async function editBookmark(bm) {
  const r = await askName('Bookmark', bm, [
    { label: 'Save name', value: 'save', primary: true },
    { label: 'Delete bookmark', value: 'del' },
  ]);
  if (r.button === 'save' && r.name)
    changeBookmark(bm.id, (x) => {
      x.name = r.name;
    });
  if (r.button === 'del') {
    saveBookmarks(bookmarks().filter((x) => x.id !== bm.id));
    setStatus('Bookmark deleted.');
  }
}
// a bookmark in a menu: tap opens it, ✎ renames or deletes it and then opens the menu again
export function bookmarkRow(bm, label, closeMenu, openMenu) {
  const row = document.createElement('div'),
    open = document.createElement('button'),
    edit = document.createElement('button');
  row.className = 'pm-bm';
  open.type = edit.type = 'button';
  open.setAttribute('role', 'menuitem');
  open.innerHTML = `<span class="pm-name">★ ${esc(label)}</span><span class="pm-meta">${span(bm)}</span>`;
  open.addEventListener('click', () => {
    closeMenu();
    openBookmark(bm);
  });
  edit.setAttribute('role', 'menuitem');
  edit.className = 'pm-bm-ed';
  edit.textContent = '✎';
  edit.title = 'Rename or delete';
  edit.setAttribute('aria-label', 'Rename or delete the bookmark ' + bm.name);
  edit.addEventListener('click', async (e) => {
    e.stopPropagation();
    closeMenu();
    await editBookmark(bm);
    openMenu();
  });
  row.append(open, edit);
  return row;
}
// the ribbon: filled when the open song has bookmarks, with their number
export function paintRibbon() {
  const n = bookmarksHere().length;
  for (const b of [$('#secBtn'), $('#sheetBm')]) {
    const count = b.querySelector('.bm-n');
    b.classList.toggle('has-bm', n > 0);
    count.hidden = !n;
    count.textContent = n;
    b.setAttribute('aria-label', n ? 'Bookmarks, ' + n : 'Bookmarks');
  }
}
export function initBookmarks() {
  onBookmarksChanged(paintRibbon);
}
