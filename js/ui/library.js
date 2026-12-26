// The song library on the screen: the parts (separate libraries, e.g. Soprano 1, Alto 2, Tenor), the song list,
// deleting a song, the moderator's song list (order, move to and copy to another part) and the storage line.
// Opening a song is in open-song.js (openLibSong).
import { S, $, partOf } from '../state.js';
import { openLibSong } from './open-song.js';
import { readText, save, saveJSON } from '../prefs.js';
import {
  backsOf,
  libChange,
  libDel,
  libGet,
  libListLight,
  libMeta,
  libPut,
  libUnreadable,
  libUpdate,
  saveSongOrder,
  sortSongs,
} from '../storage.js';
import { forgetSong, shareFileName, shareLinks, shareNames } from '../choices.js';
import { shortUrlFor } from '../share.js';
import { esc, fmtMB, fmtT, withoutPart } from '../lib/format.js';
import { dlg, setStatus } from './messages.js';
import { setMode } from './modes.js';
import { RANGES } from '../lib/ranges.js';
import { partRanges, rangeKey } from '../ranges.js';
import { RT } from '../mic.js';
import { paintSkipList } from './share-links.js';
import { paintUnpub, unpubMark } from './unpublished.js';
import { sugStateFor } from './suggest.js';

S.parts = [];
S.part = null;

async function showStorage() {
  try {
    if (!navigator.storage || !navigator.storage.estimate) return;
    const e = await navigator.storage.estimate();
    $('#storeText').textContent =
      'Part Coach uses ' +
      fmtMB(e.usage || 0) +
      ' on this device' +
      (e.quota ? ' · room for about ' + fmtMB(Math.max(0, e.quota - (e.usage || 0))) + ' more' : '') +
      '.';
  } catch (x) {} // only information in Settings
}
// ===== parts (separate libraries, e.g. Soprano 1, Alto 2, Tenor) =====
export function partsSave() {
  saveJSON('pc-parts', S.parts, 'the list of parts');
  save('pc-part', S.part, 'which part is chosen');
}
export async function initParts() {
  const songs = await libMeta();
  let parts = null;
  try {
    parts = JSON.parse(readText('pc-parts') || 'null');
  } catch (e) {} // unreadable: the parts are found again from the songs below
  if (!Array.isArray(parts)) {
    parts = [];
    const untagged = songs.filter((x) => !x.part);
    if (untagged.length) {
      for (const x of untagged) {
        x.part = 'Tenor'; // in the list; in the song only this one field: x has no audio, saving x itself would erase it (3.16.1)
        await libChange(x.id, (s) => {
          s.part = 'Tenor';
        });
      }
      parts.push('Tenor');
    }
  }
  songs.forEach((x) => {
    if (x.part && !parts.includes(x.part)) parts.push(x.part);
  });
  if (!parts.length) parts.push('My songs');
  S.parts = parts;
  const cur = readText('pc-part');
  S.part = parts.includes(cur) ? cur : parts[0];
  if (!libUnreadable()) partsSave(); // the songs could not be read: these parts may not be all
}
export function ensurePart(name) {
  if (name && !S.parts.includes(name)) {
    S.parts.push(name);
    partsSave();
  }
}
export function setPart(name) {
  ensurePart(name);
  S.part = name;
  partsSave();
  renderLib();
}
function cleanPartName(v) {
  return String(v || '')
    .replace(/[\\/:*?"<>|]/g, '')
    .trim()
    .slice(0, 40);
}
function renderParts(songs) {
  // (not when the songs could not be read: the part only looks empty then)
  if (!libUnreadable() && S.parts.length > 1 && S.parts.includes('My songs') && !songs.some((x) => x.part === 'My songs')) {
    S.parts = S.parts.filter((n) => n !== 'My songs');
    if (S.part === 'My songs') S.part = S.parts[0];
    partsSave();
  }
  const sel = $('#partSel');
  sel.innerHTML = '';
  S.parts.forEach((n) => {
    const o = document.createElement('option');
    o.value = n;
    o.textContent = n + ' (' + songs.filter((x) => partOf(x) === n).length + ')';
    sel.appendChild(o);
  });
  sel.value = S.part;
  $('#partDel').disabled = S.parts.length < 2 || songs.some((x) => partOf(x) === S.part);
  $('#partRange').value = rangeKey(S.part);
  renderParts._last = true;
  $('#shortEx').textContent = shortUrlFor(S.part);
  $('#sharePart').textContent = S.part;
  $('#shareFile').textContent = shareFileName();
  if (document.activeElement !== $('#shareName')) $('#shareName').value = shareFileName().replace(/\.zip$/i, '');
  {
    const sp = $('#sharePartSel');
    if (sp) {
      sp.innerHTML = '';
      S.parts.forEach((n) => {
        const o = document.createElement('option');
        o.value = n;
        {
          const k = songs.filter((x) => partOf(x) === n).length;
          o.textContent = n + ' (' + k + ' song' + (k === 1 ? '' : 's') + ')';
        }
        sp.appendChild(o);
      });
      sp.value = S.part;
    }
  }
  paintUnpub();
  const ln = shareLinks()[S.part] || '';
  if (document.activeElement !== $('#shareIn')) $('#shareIn').value = ln;
  $('#shareText').textContent = '';
}
export async function newPart() {
  const n = cleanPartName(prompt('Name of the new part (for example Alto 1):', ''));
  if (!n) return;
  if (S.parts.includes(n)) {
    setPart(n);
    return;
  }
  setPart(n);
  setStatus('New part ' + n + '. Songs you separate or add now go into it.');
}
export async function renamePart() {
  const old = S.part,
    n = cleanPartName(prompt('New name for ' + old + ':', old));
  if (!n || n === old) return;
  if (S.parts.includes(n)) {
    setStatus('There is already a part called ' + n + '.', true);
    return;
  }
  for (const l of await libListLight()) if (partOf(l) === old) await libUpdate(l.id, { part: n });
  S.parts[S.parts.indexOf(old)] = n;
  S.part = n;
  const L = shareLinks();
  if (L[old]) {
    L[n] = L[old];
    delete L[old];
    saveJSON('pc-sharelinks', L, 'the share links');
  }
  {
    const N = shareNames();
    if (N[old]) {
      N[n] = N[old];
      delete N[old];
      saveJSON('pc-sharenames', N, 'the share file names');
    }
  }
  partsSave();
  renderLib();
}
export function deletePart() {
  if (S.parts.length < 2) return;
  S.parts = S.parts.filter((n) => n !== S.part);
  S.part = S.parts[0];
  partsSave();
  renderLib();
}
export async function renderLib() {
  setTimeout(paintSkipList, 0);
  showStorage();
  const all = await libMeta();
  renderParts(all);
  const songs = sortSongs(all.filter((x) => partOf(x) === S.part)).map((s) => ({
    id: s.id,
    uid: s.uid,
    name: s.name,
    created: s.created,
    dur: s.dur,
    nb: s.nb != null ? s.nb : backsOf(s).length,
  }));
  const list = $('#songList');
  list.innerHTML = '';
  $('#libEmpty').hidden = songs.length > 0;
  $('#libEmpty').textContent = libUnreadable()
    ? 'Your songs could not be read. Part Coach has not deleted anything: close it and open it again.'
    : 'No songs in this part yet. Add them from the link your moderator shared.';
  $('#libN').hidden = !songs.length; // the number on the Songs tab
  $('#libN').textContent = songs.length;
  renderAdmSongs(songs);
  for (const s of songs) {
    list.appendChild(songRow(s));
  }
  markOpenSong();
}
// the open song stands out; called when the list is drawn and when Songs opens
export function markOpenSong() {
  for (const r of document.querySelectorAll('#songList .song-row'))
    r.classList.toggle('now', !!S.cur && String(S.cur.libId) === r.dataset.sid);
}
// one line per song: a tap opens it in the tab you came from; ⋯ shows the rest under it (3.2.51)
let unfolded = null; // the song whose ⋯ is open
function songRow(s) {
  const row = document.createElement('div'),
    backs = s.nb > 1 ? s.nb + ' backings' : s.nb ? 'backing' : 'no backing',
    name = withoutPart(s.name, S.part);
  row.className = 'song-row';
  row.dataset.sid = s.id;
  row.innerHTML =
    `<button type="button" class="song-open" title="Open this song"><b></b><span>${fmtT(s.dur)} · ${backs}</span></button>` +
    `<button type="button" class="song-more" aria-expanded="false" title="More: practise, delete, details"><svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg></button>`;
  const [open, more] = row.children;
  open.querySelector('b').textContent = name;
  open.addEventListener('click', () => openLibSong(s.id));
  more.setAttribute('aria-label', 'More for ' + name);
  const fold = (on) => {
    more.setAttribute('aria-expanded', String(on));
    row.querySelector('.song-extra')?.remove();
    if (on) row.append(songExtra(s));
  };
  more.addEventListener('click', () => {
    const on = unfolded !== s.id,
      other = document.querySelector('#songList .song-more[aria-expanded="true"]');
    if (other && other !== more) other.click(); // one at a time
    unfolded = on ? s.id : null;
    fold(on);
  });
  if (unfolded === s.id) fold(true);
  return row;
}
// what ⋯ shows: when it came, how your suggestion went, Practise and Delete
function songExtra(s) {
  const box = document.createElement('div'),
    state = s.uid && sugStateFor(s.uid),
    facts = document.createElement('span');
  box.className = 'song-extra';
  facts.className = 'small';
  facts.textContent = 'Added ' + new Date(s.created).toLocaleDateString() + (state ? ' · ' + state : '');
  const mk = (label, fn, cls) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    if (cls) b.className = cls;
    b.addEventListener('click', () => fn(b));
    return b;
  };
  const practise = mk('Practise', async () => (await openLibSong(s.id)) && setMode('practise'));
  const del = mk('Delete', (b) => {
    if (b.dataset.armed) {
      forgetSong(s);
      unpubMark(S.part, s.name, 'deleted');
      libDel(s.id).then(renderLib);
      return;
    }
    b.dataset.armed = '1';
    b.textContent = 'Tap again to delete';
    b.classList.add('danger');
    setTimeout(() => {
      if (!b.isConnected) return;
      delete b.dataset.armed;
      b.textContent = 'Delete';
      b.classList.remove('danger');
    }, 4000);
  });
  box.append(facts, practise, del);
  return box;
}
function renderAdmSongs(songs) {
  const box = $('#admSongs');
  if (!box) return;
  $('#admPart').textContent = S.part;
  document.querySelectorAll('.adm-part-name,.rest-part').forEach((e) => (e.textContent = S.part));
  box.innerHTML = '';
  if (!songs.length) {
    box.innerHTML = '<span class="small">No songs in this part yet.</span>';
    return;
  }
  for (const [k, s] of songs.entries()) {
    const row = document.createElement('div');
    row.className = 'song-row';
    row.dataset.sid = s.id;
    row.innerHTML =
      '<div class="take-info"><b><span class="adm-n"></span><span class="adm-name"></span></b><span class="small adm-moved" hidden></span></div>';
    row.querySelector('.adm-n').textContent = k + 1 + '. ';
    row.querySelector('.adm-name').textContent = s.name;
    const arr = document.createElement('div');
    arr.className = 'adm-arrows';
    for (const [lab, dir, al] of [
      ['▲', -1, 'Move up'],
      ['▼', 1, 'Move down'],
    ]) {
      const a = document.createElement('button');
      a.type = 'button';
      a.className = 'pm-mv';
      a.textContent = lab;
      a.dataset.mv = s.id + ':' + dir;
      a.setAttribute('aria-label', al + ': ' + s.name);
      a.disabled = dir < 0 ? k === 0 : k === songs.length - 1;
      a.addEventListener('click', () => moveSong(s.id, dir));
      arr.appendChild(a);
    }
    row.appendChild(arr);
    if (S.parts.length > 1) {
      const mv = document.createElement('select');
      mv.className = 'sel move';
      mv.setAttribute('aria-label', 'Move to another part');
      mv.innerHTML = '<option value="">Move to…</option>';
      S.parts
        .filter((n) => n !== S.part)
        .forEach((n) => {
          const o = document.createElement('option');
          o.value = n;
          o.textContent = n;
          mv.appendChild(o);
        });
      mv.addEventListener('change', async () => {
        if (!mv.value) return;
        const rec = await libGet(s.id);
        if (rec) {
          unpubMark(partOf(rec), s.name, 'moved to ' + mv.value);
          unpubMark(mv.value, s.name, 'moved here from ' + partOf(rec));
          const to = mv.value;
          await libChange(
            s.id,
            (r) => {
              r.part = to;
              delete r.ord;
            },
            { edit: true },
          );
        }
        setStatus(s.name + ' moved to ' + mv.value + '.');
        renderLib();
      });
      row.appendChild(mv);
      const cp = document.createElement('select');
      cp.className = 'sel move';
      cp.setAttribute('aria-label', 'Copy to another part');
      cp.innerHTML = '<option value="">Copy to…</option>';
      S.parts
        .filter((n) => n !== S.part)
        .forEach((n) => {
          const o = document.createElement('option');
          o.value = n;
          o.textContent = n;
          cp.appendChild(o);
        });
      cp.addEventListener('change', async () => {
        const to = cp.value;
        cp.value = '';
        if (to) await copySongTo(s.id, to);
      });
      row.appendChild(cp);
    }
    box.appendChild(row);
  }
}
// copy a song (audio, pitch line, lyrics, timing, sheet, backings, beat grid) into another part
export async function copySongTo(id, part) {
  const src = await libGet(id);
  if (!src) return;
  const sameL = (await libListLight()).find((x) => partOf(x) === part && x.name === src.name),
    same = sameL ? await libGet(sameL.id) : null;
  const data = { ...src };
  delete data.id;
  delete data.uid;
  delete data.updated;
  delete data.ord;
  data.part = part;
  if (same) {
    const r = await dlg({
      title: 'Replace the song in ' + part + '?',
      html:
        '<p class="kv-sub">' +
        esc(part) +
        ' already has “' +
        esc(src.name) +
        "”. Its pitch line, lyrics, timing and backings would be replaced by this one. This can't be undone.</p>",
      buttons: [
        { label: 'Replace song', value: 'go' },
        { label: 'Keep it', value: null, primary: true },
      ],
    });
    if (r.value !== 'go') return;
    const rec = { ...data, id: same.id, uid: same.uid, created: same.created };
    if (same.ord != null) rec.ord = same.ord;
    await libPut(rec);
    setStatus('“' + src.name + '” in ' + part + ' now matches this one.');
  } else {
    data.created = Date.now();
    await libPut(data);
    setStatus('“' + src.name + '” copied to ' + part + '.');
  }
  unpubMark(part, src.name, same ? 'replaced by a copy from ' + partOf(src) : 'copied here from ' + partOf(src));
  renderLib();
}
async function moveSong(id, dir) {
  unpubMark(S.part, 'Song order', 'changed');
  const m = $('#admSongs'),
    list = sortSongs((await libListLight()).filter((x) => partOf(x) === S.part)),
    i = list.findIndex((x) => x.id === id),
    j = i + dir;
  if (i < 0 || j < 0 || j >= list.length) return;
  const r0 = m.querySelector('[data-sid="' + id + '"]'),
    top0 = r0 ? r0.getBoundingClientRect().top : null;
  [list[i], list[j]] = [list[j], list[i]];
  await saveSongOrder(list);
  await renderLib();
  // the moved song stays under your finger (the page scrolls with it), lights up and says where it is now
  const r = m.querySelector('[data-sid="' + id + '"]');
  if (r) {
    if (top0 != null) window.scrollBy(0, r.getBoundingClientRect().top - top0);
    r.classList.add('adm-flash');
    const note = r.querySelector('.adm-moved');
    note.hidden = false;
    note.textContent =
      (dir > 0 ? '↓' : '↑') +
      ' moved ' +
      (dir > 0 ? 'down' : 'up') +
      ': now ' +
      (j + 1) +
      ' of ' +
      list.length +
      (dir > 0 ? ', after ' + list[j - 1].name : ', before ' + list[j + 1].name);
    clearTimeout(moveSong._t);
    moveSong._t = setTimeout(() => {
      r.classList.remove('adm-flash');
      note.hidden = true;
    }, 2500);
  }
  setStatus(list[j].name + ' is now ' + (j + 1) + ' of ' + list.length + ' in ' + S.part + '.');
  const a = m.querySelector('[data-mv="' + id + ':' + dir + '"]');
  if (a && !a.disabled) a.focus({ preventScroll: true });
  else {
    const o = m.querySelector('[data-mv="' + id + ':' + -dir + '"]');
    if (o) o.focus({ preventScroll: true });
  }
}

// a part's voice range, chosen in the library; songs already analysed keep their pitch line
export function setPartRange(v) {
  const L = partRanges();
  L[S.part] = v;
  saveJSON('pc-partrange', L, 'the voice range');
  if (!S.curPart || S.curPart === S.part) RT.cm = null;
  renderParts._last && renderLib();
  setStatus(S.part + ' now uses ' + RANGES[v].label.toLowerCase() + '. New pitch lines in this part use it; for an existing song use Find pitch line again in the editor.');
}
