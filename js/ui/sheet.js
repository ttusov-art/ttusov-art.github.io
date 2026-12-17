// The lyrics sheet on the screen: opening and closing it, its table, which columns show, text size and font,
// following the song, and printing. Melody shapes: sheet-shapes.js; phrases and loops: sheet-loop.js; the PDF: sheet-pdf.js.
import { sheetColours } from './checkup-report.js';
import { S, $ } from '../state.js';
import { stop, play } from './player.js';
import { dlg } from './messages.js';
import { songTime } from '../time.js';
import { linesInCell, sectionsOf, sectionType, sheetFromLyrics, sheetMap } from '../lib/lyric-sheet.js';
import { initShapes, moveDots, reopenShapes } from './sheet-shapes.js';
import { initSheetLoop, sheetLoopMark } from './sheet-loop.js';
import { initSheetPdf, renderLyrSnap } from './sheet-pdf.js';

const part = () => S.curPart || S.part;
// what this device remembers; a value that cannot be read counts as not there
function recall(key, empty) {
  try {
    return JSON.parse(localStorage.getItem(key)) || empty;
  } catch (e) {
    return empty;
  }
}
function remember(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch (e) {}
}

export const sheetIsOpen = () => !$('#sheetView').hidden;
const hasPdf = () => !!(S.sheet && S.sheet.rows && S.sheet.rows.length);
// the buttons that open the sheet are there when the song has a PDF's table or lyric lines (the warm-up has only syllables)
export function renderSheetBtns() {
  setTimeout(renderLyrSnap, 0);
  const has = hasPdf() || (S.lyrics.length > 0 && !(S.cur && S.cur.warmup));
  $('#sheetOpen').disabled = !has;
  $('#sheetOpen2').hidden = !has;
  $('#sheetOpen3').hidden = !has;
}
// the sections for the song map, the Jump menu and the check-up (kept until the sheet or the lyrics change)
export function songSections() {
  const rows = S.sheet ? S.sheet.rows : null,
    key = part() + '|' + S.lyrics.map((l) => l.t + l.text).join('|'),
    kept = S.secCache;
  if (kept && kept.rows === rows && kept.key === key) return kept.list;
  S.secCache = { rows, key, list: sectionsOf(S.sheet, S.lyrics, part()) };
  return S.secCache.list;
}

// ----- hidden columns: each song keeps its own choice; a song opened for the first time hides the columns whose names
// you have hidden anywhere (a shared list that only loses a name when you show that column again) -----
const hiddenNames = () => recall('pc-sheethide', []);
const hiddenBySong = () => recall('pc-sheethide-song', {});
const nameKey = (n) => String(n).trim().toLowerCase().replace(/\s+/g, ' ');
const songKey = () => S.curUid || (S.cur && S.cur.libId != null ? 'lib' + S.cur.libId : '');
function hiddenCols(cols) {
  const k = songKey(),
    own = k && hiddenBySong()[k],
    names = new Set(hiddenNames().map(nameKey)),
    h = cols.filter((c) => (Array.isArray(own) ? own.includes(c) : names.has(nameKey(c))));
  return h.length < cols.length ? h : []; // never all of them
}
function toggleCol(name, cols) {
  let h = hiddenCols(cols);
  const hide = !h.includes(name);
  if (!hide) h = h.filter((x) => x !== name);
  else if (h.length < cols.length - 1) h.push(name);
  else return; // one column always stays
  const k = songKey();
  if (k) remember('pc-sheethide-song', JSON.stringify({ ...hiddenBySong(), [k]: h }));
  const names = hiddenNames().filter((x) => nameKey(x) !== nameKey(name));
  if (hide) names.push(name);
  remember('pc-sheethide', JSON.stringify(names));
}

// ----- the table -----
const el = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
};
// a line of your part with a time: tap for its shape, hold for a loop. Row numbers: see subRows
function makeTappable(td, row, span) {
  td.classList.add('tap');
  td.dataset.r = row;
  td.dataset.a = span.a;
  td.dataset.b = span.b;
  td.title = 'Tap to see the melody shape';
  td.setAttribute('role', 'button');
  td.tabIndex = 0;
}
// draws the sheet (again) and shows it
export function openSheet() {
  if (!hasPdf() && !S.lyrics.length) return;
  // without a PDF the lyric lines themselves are the sheet: one column, one row per line
  const typed = hasPdf() ? null : sheetFromLyrics(S.lyrics, part()),
    sh = typed ? typed.sheet : S.sheet,
    { mine, spans } = typed ? { mine: 0, spans: typed.spans } : sheetMap(sh, S.lyrics, part()),
    split = spans.map((span) => (span && !typed ? linesInCell(S.lyrics, span) : null));
  const hide = hiddenCols(sh.cols),
    show = sh.cols.map((n) => !hide.includes(n)),
    labels = sh.rows.some((r) => r.label);
  $('#sheetTitle').textContent = sh.title || $('#songName').textContent || 'Lyrics';
  $('#sheetParts').replaceChildren(
    ...sh.cols.map((n, k) => {
      const b = el('button', '', n + (k === mine ? ' (you)' : ''));
      b.type = 'button';
      b.setAttribute('aria-pressed', String(show[k]));
      b.addEventListener('click', () => {
        toggleCol(n, sh.cols);
        openSheet();
      });
      return b;
    }),
  );
  $('#sheetTable').replaceChildren(
    columnWidths(show, labels),
    headRow(sh, show, labels, mine),
    bodyRows(sh, show, labels, mine, spans, split),
  );
  $('#sheetParts').hidden = sh.cols.length < 2; // nothing to choose
  $('#sheetHint').textContent = spans.some(Boolean)
    ? 'Tap a line of your part to see the shape of its melody. Long-press to loop it.'
    : 'Time your lines first (Lyrics, Tap to time). Then you can tap a line for its melody and the sheet follows the song.';
  applySheetType();
  $('#sheetView').hidden = false;
  document.body.style.overflow = 'hidden';
  sheetColours();
  sheetLoopMark();
  reopenShapes();
  // the rows are new: mark the line at the playhead again, and leave the view where it is
  const line = lineAtPlayhead();
  markLine(line);
  S.sheetSec = line && sectionRow(line);
}
function columnWidths(show, labels) {
  const cg = el('colgroup');
  if (labels) cg.append(el('col', 'lab'));
  show.forEach((on) => on && cg.append(el('col')));
  return cg;
}
function headRow(sh, show, labels, mine) {
  const head = el('thead'),
    tr = el('tr');
  if (labels) tr.append(el('th', 'lab'));
  sh.cols.forEach((n, k) => show[k] && tr.append(el('th', k === mine ? 'mine' : '', n)));
  head.append(tr);
  return head;
}
// split: for a long cell that covers several timed lyric lines, those lines (else null)
function bodyRows(sh, show, labels, mine, spans, split) {
  const body = el('tbody');
  let type = 'intro',
    other = 0; // sections with a name of their own take the colours in turn
  sh.rows.forEach((r, ri) => {
    if (r.label) type = sectionType(r.label) || ['verse', 'chorus', 'bridge', 'pre'][other++ % 4];
    const tr = el('tr', (r.label ? 'sec ' : '') + 'st-' + type),
      span = spans[ri],
      lines = split[ri];
    if (labels) tr.append(el('td', 'lab', r.label || ''));
    let any = false,
      prev = null,
      prevK = -2;
    r.cells.forEach((c, k) => {
      if (!show[k]) return;
      const own = k === mine;
      if (r.cont && r.cont[k] && prev && prevK === k - 1 && prev.textContent === (c || '')) {
        // a merged cell of the PDF stays one wide cell
        prev.colSpan++;
        prevK = k;
        if (own) prev.classList.add('mine');
        if (own && span && !prev.classList.contains('tap')) makeTappable(prev, ri, span);
        return;
      }
      const td = el('td', own ? 'mine' : '', c || '');
      if (c) any = true;
      prev = td;
      prevK = k;
      if (own && span) {
        makeTappable(td, ri, span);
        if (lines) {
          // each line gets its own row (subRows)
          td.textContent = lines[0].text;
          td.dataset.b = lines[0].b;
        }
      }
      tr.append(td);
    });
    if (!any && !r.label) tr.classList.add('empty');
    body.append(tr);
    if (lines && show[mine]) body.append(...subRows(lines.slice(1), ri, show, labels, mine, type));
  });
  return body;
}
// the second and later lines of a long cell, numbered from 100000 so they never mix with the sheet's own rows
function subRows(lines, ri, show, labels, mine, type) {
  return lines.map((x, j) => {
    const tr = el('tr', 'st-' + type + ' sub');
    if (labels) tr.append(el('td', 'lab'));
    show.forEach((on, k) => {
      if (!on) return;
      const td = el('td', k === mine ? 'mine' : '', k === mine ? x.text : null);
      if (k === mine) makeTappable(td, 100000 + ri * 100 + j + 1, x);
      tr.append(td);
    });
    return tr;
  });
}
export function closeSheet() {
  if (!sheetIsOpen()) return;
  $('#sheetView').hidden = true;
  document.body.style.overflow = '';
}
// opened with a button: from the top, then to the line at the playhead
function openFromTop() {
  openSheet();
  $('.sheet-body').scrollTop = 0;
  S.sheetSec = null;
  requestAnimationFrame(() => sheetFollow(true));
}

// ----- text size and font (per device) -----
const FONTS = {
  app: 'var(--font-body)',
  atkinson: '"Atkinson Hyperlegible",Verdana,system-ui,sans-serif',
  verdana: 'Verdana,"DejaVu Sans","Segoe UI",system-ui,sans-serif',
  serif: 'Georgia,"Times New Roman",serif',
};
const textSize = (px) => Math.max(11, Math.min(30, px));
function sheetType() {
  const t = recall('pc-sheettype', {});
  return {
    fs: textSize(+t.fs || (innerWidth < 480 ? 14 : 15)),
    font: FONTS[t.font] ? t.font : 'app',
  };
}
function applySheetType(t = sheetType()) {
  const tb = $('#sheetTable');
  tb.style.setProperty('--sheet-fs', t.fs + 'px');
  tb.style.setProperty('--sheet-font', FONTS[t.font]);
  $('#sheetFont').value = t.font;
  if (t.font === 'atkinson' && !$('#atkFont')) {
    const l = document.createElement('link');
    l.id = 'atkFont';
    l.rel = 'stylesheet';
    l.href = 'fonts/atkinson.css';
    document.head.appendChild(l);
  }
}
function setSheetType(change) {
  const t = { ...sheetType(), ...change };
  remember('pc-sheettype', JSON.stringify(t));
  applySheetType(t);
}
function setCompact(on) {
  $('.sheet-bar').classList.toggle('compact', on);
  const b = $('#sheetMore'),
    t = on ? 'Show the sheet options' : 'Hide the sheet options';
  b.setAttribute('aria-expanded', String(!on));
  b.title = t;
  b.setAttribute('aria-label', t);
  remember('pc-sheetcompact', on ? '1' : '0');
}

// ----- following the song: the line at the playhead is marked and kept in view -----
function lineAtPlayhead() {
  const t = songTime();
  let best = null;
  for (const td of document.querySelectorAll('#sheetTable td.tap')) {
    const a = +td.dataset.a;
    if (isFinite(a) && a <= t + 0.02 && (!best || a >= +best.dataset.a)) best = td;
  }
  return best && t > +best.dataset.b + 1.5 && !S.playing ? null : best; // paused well after the line ended: nothing
}
function markLine(td) {
  if (S.sheetNow) S.sheetNow.classList.remove('now');
  S.sheetNow = td;
  if (td) td.classList.add('now');
}
// the first row of the section a line is in
function sectionRow(td) {
  let tr = td.closest('tr');
  while (!tr.classList.contains('sec') && tr.previousElementSibling) tr = tr.previousElementSibling;
  return tr;
}
export function sheetFollow(force) {
  if (!sheetIsOpen()) return;
  moveDots(songTime());
  const line = lineAtPlayhead();
  if (line === S.sheetNow && !force) return;
  markLine(line);
  if (line) scrollToLine(line, force);
}
function scrollToLine(td, force) {
  const sc = $('.sheet-body'),
    r = td.getBoundingClientRect(),
    v = sc.getBoundingClientRect(),
    go = (top) => sc.scrollTo({ top, behavior: force ? 'auto' : 'smooth' });
  // a new section starts: if all of it fits on the screen, bring its start to the top
  const start = sectionRow(td);
  if (start !== S.sheetSec) {
    S.sheetSec = start;
    let end = start;
    for (let n = start.nextElementSibling; n && !n.classList.contains('sec'); n = n.nextElementSibling)
      if (!n.classList.contains('empty')) end = n;
    const head = $('#sheetTable thead').offsetHeight,
      a = start.getBoundingClientRect(),
      b = end.getBoundingClientRect();
    if (b.bottom - a.top <= v.height - head - 20) {
      go(sc.scrollTop + (a.top - v.top) - head - 4);
      return;
    }
  }
  if (force || r.top < v.top + 40 || r.bottom > v.bottom - 40) go(sc.scrollTop + (r.top - v.top) - v.height * 0.3);
}

async function printSheet() {
  if (S.playing) stop();
  let light = false;
  try {
    light = localStorage.getItem('pc-printlight') === '1';
  } catch (e) {}
  const r = await dlg({
    title: 'Print the lyrics',
    html: '<p class="kv-sub">Full colour keeps the coloured sections. The lighter version uses much less ink: white background, thin grey lines and shapes.</p>',
    buttons: [
      { label: 'Lighter (less ink)', value: 'light', primary: light },
      { label: 'Full colour', value: 'full', primary: !light },
      { label: 'Cancel', value: null },
    ],
  });
  if (!r.value) return;
  light = r.value === 'light';
  remember('pc-printlight', light ? '1' : '0');
  document.body.classList.toggle('print-light', light);
  setTimeout(() => window.print(), 50);
}

// called once at the start
export function initSheet() {
  $('#sheetOpen').addEventListener('click', openFromTop);
  $('#sheetOpen2').addEventListener('click', openFromTop);
  // this one lies on the graph, which must not take the press
  $('#sheetOpen3').addEventListener('pointerdown', (e) => e.stopPropagation());
  $('#sheetOpen3').addEventListener('click', (e) => {
    e.stopPropagation();
    openFromTop();
  });
  $('#sheetClose').addEventListener('click', closeSheet);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeSheet();
  });
  $('#sheetPrint').addEventListener('click', printSheet);
  $('#sheetPlay').addEventListener('click', () => (S.playing || S.review ? stop() : play()));
  $('#sheetMore').addEventListener('click', () => setCompact(!$('.sheet-bar').classList.contains('compact')));
  if (recall('pc-sheetcompact', 0) === 1) setCompact(true);
  $('#sheetSmaller').addEventListener('click', () => setSheetType({ fs: textSize(sheetType().fs - 1) }));
  $('#sheetBigger').addEventListener('click', () => setSheetType({ fs: textSize(sheetType().fs + 1) }));
  $('#sheetFont').addEventListener('change', (e) => setSheetType({ font: e.target.value }));
  initSheetLoop(); // before the shapes: a long press must be able to stop the tap
  initShapes();
  initSheetPdf();
}
