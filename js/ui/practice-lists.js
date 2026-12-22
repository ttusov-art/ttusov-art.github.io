// "Practise bookmarks": choosing what to practise. Named lists of bookmarks with repeats, the pause in between, and continuing
// where you stopped. The playthrough itself: practice.js.
import { S, $ } from '../state.js';
import * as store from '../bookmarks.js';
import { endOf, gapOf, phraseEnd, practiceTime } from '../bookmarks.js';
import { readJSON, saveJSON } from '../prefs.js';
import { esc, fmtDur } from '../lib/format.js';
import { newSugId } from '../inbox.js';
import { libGet, libMeta } from '../storage.js';
import { dlg, setStatus } from './messages.js';
import { startPractice, stopPractice } from './practice.js';

const many = (n) => (n > 1 ? 's' : '');
const minus = '<button type="button" aria-label="Fewer repeats">−</button>',
  plus = '<button type="button" aria-label="More repeats">+</button>';
const icon = (d) =>
  `<svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const HTML = `<div class="pr-dlg">
  <div class="pr-top"><select id="prSel" aria-label="Practice list"></select>
    <button type="button" class="pr-pic" id="prRen" aria-label="Rename or delete this list" title="Rename or delete this list">${icon('<path d="M4 20l1-4L16.5 4.5l3 3L8 19z"/>')}</button>
    <button type="button" class="pr-pic" id="prNew" aria-label="New list" title="New list">${icon('<path d="M12 5v14M5 12h14"/>')}</button></div>
  <div class="pr-top" id="prRenRow" hidden><input id="prName" type="text" maxlength="40" class="bm-in" aria-label="Name of this list"><button type="button" id="prRenOk">Done</button><button type="button" id="prDel">Delete list</button></div>
  <div class="pr-resume" id="prResume" hidden><span></span><button type="button" id="prResumeGo">Continue</button></div>
  <div class="pr-set"><span>Repeat each</span><span class="pr-rep"><button type="button" id="prDefDn" aria-label="Fewer repeats">−</button><b id="prDef"></b><button type="button" id="prDefUp" aria-label="More repeats">+</button></span></div>
  <div class="pr-set"><label for="prGap">Pause between</label><select id="prGap"><option value="0">none</option><option value="2">2 s</option><option value="5">5 s</option><option value="10">10 s</option></select></div>
  <div class="pr-all"><span id="prPart"></span><button type="button" id="prAllOn">Select all</button><button type="button" id="prAllOff">Clear</button></div>
  <div id="prList"></div></div>`;
// "Angels - Tenor" is just "Angels" here: every song in this window is of the part named above the list
function shortName(name) {
  const end = ' - ' + S.part;
  return name.length > end.length && name.toLowerCase().endsWith(end.toLowerCase()) ? name.slice(0, -end.length) : name;
}

const SONG_KEY = 'pc-prac-song'; // repeats and pause of Practise this song
let all = [], // the bookmarks of this part: [{ bm, s: song }]
  lists = [],
  L = null, // the chosen list
  open = new Set(); // the songs that are unfolded

export async function choosePractice() {
  stopPractice(true);
  all = store.bookmarksOfPart(await libMeta());
  if (!all.length) {
    setStatus('No bookmarks in ' + S.part + ' yet. Loop a passage and tap ☆ Bookmark this loop first.', true);
    return;
  }
  lists = store.practiceLists();
  L = lists.find((x) => x.id === store.currentListId()) || lists[0];
  if (!L) {
    L = { id: newSugId(), name: 'My practice', def: 3, items: [] };
    lists.push(L);
  }
  await openWindow('Practise bookmarks');
}
// the open song's bookmarks (3.2.50): the same window, all ticked, so you choose the repeats first. It has no named lists:
// your own lists stay as they are, only its repeats and pause are remembered
export async function practiseThisSong() {
  stopPractice(true);
  all = store.bookmarksOfPart(await libMeta()).filter((x) => store.isHere(x.bm));
  if (!all.length) return;
  const { def = 3, gap = 2 } = readJSON(SONG_KEY, {});
  lists = [];
  L = { own: true, id: '', def, gap, items: all.map((x) => ({ id: x.bm.id, rep: null })) };
  await openWindow('Practise this song');
}
async function openWindow(title) {
  await findPhraseEnds();
  save();
  open = new Set(all.filter((x) => store.isHere(x.bm)).map((x) => x.s.name));
  const r = await dlg({
    title,
    html: HTML,
    buttons: [{ label: '▶ Start', value: 'go', primary: true }], // ✕, Back or Esc closes it
    onOpen: wire,
  });
  const o = { gap: gapOf(L), listId: L.own ? null : L.id };
  if (r.value === 'go') startPractice(chosen(), o);
  if (r.value === 'resume') resume(o);
}
function resume(o) {
  const p = store.practiceProgress();
  if (!p) return;
  const items = p.ids.map((id, k) => withSong(id, p.reps[k])),
    from = items.slice(0, p.i).filter(Boolean).length, // bookmarks may have been deleted since
    left = items.filter(Boolean);
  if (left.length) startPractice(left, { ...o, from: Math.min(from, left.length - 1) });
}
// bookmarks without a loop made before they stored the end of their phrase: found once in the lyrics of their songs
async function findPhraseEnds() {
  const need = all.filter((x) => x.bm.b == null && x.bm.pe == null);
  for (const id of new Set(need.map((x) => x.s.id))) {
    const song = await libGet(id).catch(() => null);
    if (!song) continue;
    for (const { bm } of need.filter((x) => x.s.id === id)) {
      bm.pe = phraseEnd(bm.a, song.lyrics, song.dur);
      store.changeBookmark(bm.id, (x) => {
        x.pe = bm.pe;
      });
    }
  }
}
function save() {
  if (L.own) {
    saveJSON(SONG_KEY, { def: L.def, gap: L.gap }, 'the number of repeats');
    return;
  }
  store.savePracticeLists(lists);
  store.setCurrentList(L.id);
}
// an entry of the list with its bookmark and song; null = deleted, or of another part (the list keeps it)
function withSong(id, rep) {
  const x = all.find((y) => y.bm.id === id);
  return x ? { ...x, rep: rep || L.def } : null;
}
const chosen = () => L.items.map((it) => withSong(it.id, it.rep)).filter(Boolean);
const entryOf = (x) => L.items.find((it) => it.id === x.bm.id);

// ----- the dialog -----
function wire(body, done) {
  const total = document.createElement('span'); // next to Start, so it is always in sight
  total.className = 'pr-total';
  total.id = 'prTotal';
  $('#dlgBtns').prepend(total);
  $('#prPart').textContent = S.part || 'Songs';
  $('#prSel').parentElement.hidden = !!L.own;
  const on = (sel, type, run) => $(sel).addEventListener(type, run);
  const click = (sel, run) => on(sel, 'click', run);
  const changed = () => {
    save();
    paintList();
  };
  const rename = (show) => {
    $('#prRenRow').hidden = !show;
    if (!show) return;
    $('#prName').focus();
    $('#prName').select();
  };
  const repeats = (d) => {
    L.def = Math.max(1, Math.min(30, L.def + d));
    changed();
  };
  const another = (list) => {
    L = list;
    save();
    paintLists();
    paintList();
  };
  click('#prAllOn', () => select(all, true));
  click('#prAllOff', () => select(all, false));
  click('#prDefDn', () => repeats(-1));
  click('#prDefUp', () => repeats(1));
  click('#prRen', () => rename($('#prRenRow').hidden));
  click('#prRenOk', () => rename(false));
  click('#prResumeGo', () => done('resume'));
  click('#prNew', () => {
    const list = { id: newSugId(), name: 'List ' + (lists.length + 1), def: L.def, gap: L.gap, items: [] };
    lists.push(list);
    another(list);
    rename(true);
  });
  click('#prDel', () => {
    if (lists.length < 2) return;
    lists = lists.filter((x) => x !== L);
    another(lists[0]);
    rename(false);
  });
  on('#prSel', 'change', (e) => another(lists.find((x) => x.id === e.target.value) || L));
  on('#prGap', 'change', (e) => {
    L.gap = +e.target.value;
    changed();
  });
  on('#prName', 'input', (e) => {
    L.name = e.target.value.trim() || 'Practice list';
    save();
    $('#prSel').selectedOptions[0].textContent = L.name;
  });
  on('#prName', 'keydown', (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    rename(false);
  });
  paintLists();
  paintList();
}
function paintLists() {
  $('#prSel').replaceChildren(...lists.map((x) => new Option(x.name, x.id, false, x === L)));
  $('#prName').value = L.name;
  $('#prDel').hidden = lists.length < 2;
  $('#prGap').value = String(gapOf(L));
  const p = store.practiceProgress(),
    unfinished = !L.own && !!p && p.listId === L.id && p.i > 0 && p.i < p.ids.length;
  $('#prResume').hidden = !unfinished;
  if (unfinished)
    $('#prResume span').textContent = 'Last time you stopped at bookmark ' + (p.i + 1) + ' of ' + p.ids.length + '.';
}
function select(some, on) {
  L.items = L.items.filter((it) => on || !some.some((x) => x.bm.id === it.id));
  if (on) L.items.push(...some.filter((x) => !entryOf(x)).map((x) => ({ id: x.bm.id, rep: null })));
  save();
  paintList();
}
function paintList() {
  const card = $('#prList').closest('.kv-card'),
    place = card.scrollTop, // painting again must not jump back to the top
    buttons = () => [...$('#prList').querySelectorAll('button, input')],
    focused = buttons().indexOf(document.activeElement); // nor lose your place when you use the keyboard
  $('#prDef').textContent = L.def + '×';
  const rows = [];
  for (const name of new Set(all.map((x) => x.s.name))) {
    const own = all.filter((x) => x.s.name === name);
    rows.push(songRow(name, own));
    if (open.has(name)) rows.push(...own.map(bookmarkRow));
  }
  $('#prList').replaceChildren(...rows);
  const items = chosen(),
    n = items.length,
    loops = items.reduce((a, x) => a + x.rep, 0);
  $('#prTotal').textContent = n
    ? `${n} bookmark${many(n)} · ${loops} repeat${many(loops)} · about ${fmtDur(practiceTime(items, gapOf(L)))}` +
      (S.loop.lead ? ` (with ${S.loop.lead} s lead-in)` : '')
    : 'Tick the bookmarks you want to practise.';
  $('#dlgBtns button.primary').disabled = !n;
  $('#prAllOff').disabled = !n;
  $('#prAllOn').disabled = n === all.length;
  if (focused >= 0) buttons()[focused]?.focus({ preventScroll: true });
  card.scrollTop = place;
}
function songRow(name, own) {
  const row = document.createElement('div'),
    n = own.filter(entryOf).length,
    unfolded = open.has(name),
    full = n === own.length;
  row.className = 'pr-song' + (n ? ' some' : '');
  row.innerHTML =
    `<label class="pr-tick"><input type="checkbox" class="pr-selall" aria-label="All bookmarks of ${esc(name)}"></label>` +
    `<button type="button" class="pr-fold" aria-expanded="${unfolded}" title="${esc(name)}"><span class="pr-nm">${esc(shortName(name))}</span><span class="pr-cnt">${n ? n + ' of ' + own.length : own.length}</span><span class="pr-arrow" aria-hidden="true">${unfolded ? '▾' : '▸'}</span></button>`;
  const tick = row.querySelector('input');
  tick.checked = full;
  tick.indeterminate = n > 0 && !full;
  row.lastChild.addEventListener('click', () => {
    if (unfolded) open.delete(name);
    else open.add(name);
    paintList();
  });
  tick.addEventListener('change', () => select(own, !full));
  return row;
}
function bookmarkRow(x) {
  const it = entryOf(x),
    row = document.createElement('div'),
    long = fmtDur((endOf(x.bm) - x.bm.a) / (S.rate || 1)) + (x.bm.b == null ? ' phrase' : '');
  row.className = 'pr-item';
  row.innerHTML =
    `<label><input type="checkbox"${it ? ' checked' : ''}><span class="pr-txt"><span class="pr-bm">${esc(x.bm.name)}</span><span class="pr-len">${long}</span></span></label>` +
    (it ? `<span class="pr-rep">${minus}<b class="${it.rep ? '' : 'def'}">${it.rep || L.def}×</b>${plus}</span>` : '');
  row.querySelector('input').addEventListener('change', (e) => select([x], e.target.checked));
  if (!it) return row;
  const step = (d) => {
    const rep = Math.max(1, Math.min(30, (it.rep || L.def) + d));
    it.rep = rep === L.def ? null : rep;
    save();
    paintList();
  };
  const [fewer, more] = row.querySelectorAll('.pr-rep button');
  fewer.addEventListener('click', () => step(-1));
  more.addEventListener('click', () => step(1));
  return row;
}
// the bookmarks chosen in the Bookmarks menu, in that order, each once, round and round until Stop (3.2.46)
export async function playInARow(bms) {
  stopPractice(true);
  const items = await itemsHere(bms);
  if (items.length) startPractice(items, { round: true });
}
// bookmarks of the open song, ready for the playthrough
async function itemsHere(bms) {
  const id = S.cur && S.cur.libId;
  if (id == null) return [];
  const song = (await libMeta()).find((x) => x.id === id);
  if (!song || !S.cur || S.cur.libId !== id) return []; // another song was opened meanwhile
  return bms.map((bm) => {
    if (bm.b == null && bm.pe == null) bm.pe = phraseEnd(bm.a, S.lyrics, S.dur);
    return { bm, s: song, rep: 1 };
  });
}
