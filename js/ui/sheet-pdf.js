// Lyrics from a PDF: reading its table, using one of its columns as the lyric lines, and rebuilding a chopped sheet.
import { S, $ } from '../state.js';
import { loadScript } from '../encode.js';
import { curSongName } from './open-song.js';
import { setupActive, setupGo } from './setup-guide.js';
import { setStatus } from './messages.js';
import { saveSoon } from './edits.js';
import { showEditor } from './modes.js';
import { unpubMark } from './unpublished.js';
import { applyLyricText, lyrPendingCheck, lyrSnapping } from './lyric-editor.js';
import { readPdfTable } from '../lib/pdf-table.js';
import { bestColumn, fitRows, sheetColumns } from '../lib/lyric-sheet.js';
import { forgetShapes } from './sheet-shapes.js';
import { openSheet, renderSheetBtns, sheetIsOpen } from './sheet.js';

const part = () => S.curPart || S.part;

// the buttons and the hint below the lyric lines
export function renderLyrSnap() {
  $('#lyrSnapAll').disabled = !S.beat || !S.lyrics.length;
  const has = !!(S.sheet && S.sheet.rows && S.sheet.rows.length);
  $('#sheetFit').hidden = $('#sheetFitHint').hidden = !has;
  $('#sheetFit').disabled = !S.lyrics.length;
  $('#sheetFitUndo').hidden = !(has && S.sheet.rows0);
  const snap = lyrSnapping();
  $('#lyrHint').textContent =
    'After placing the lines, play the song and check them. Use − and + to move a line by ' +
    (snap ? 'one grid step (the smallest beat line you can see: zoom in for finer steps)' : '0.2 s') +
    ', or ▶ to play from that line.' +
    (snap ? ' New times land on the nearest visible beat line.' : '');
}

// the PDF reader is big (1.4 MB), so it is loaded only when someone picks a PDF
async function pdfJs() {
  if (!window.pdfjsLib) {
    await loadScript('lib/pdf.min.js');
    pdfjsLib.GlobalWorkerOptions.workerSrc = 'lib/pdf.worker.min.js';
  }
  return window.pdfjsLib;
}
// another song is open now: its columns have nothing to do with the last PDF
export function forgetPdf() {
  S.pdfCols = null;
  $('#lyrPdfRow').hidden = true;
}
async function importLyricsPdf(file) {
  setStatus('Reading the lyrics PDF…');
  const song = S.guideBuf; // every opened song has its own
  try {
    const sheet = await readPdfTable(await pdfJs(), new Uint8Array(await file.arrayBuffer()));
    if (S.guideBuf !== song) {
      setStatus(
        'The lyrics PDF was not used: you opened another song while it was being read. Choose it again in its song.',
        true,
      );
      return false;
    }
    const cols = sheetColumns(sheet).filter((c) => c.lines.length);
    if (!cols.length) throw new Error('no lyrics found in the columns');
    S.sheet = sheet;
    saveSheet();
    renderSheetBtns();
    S.pdfCols = cols;
    const sel = $('#lyrPdfCol');
    sel.replaceChildren(...cols.map((c, i) => new Option(c.name + ' (' + c.lines.length + ' lines)', i)));
    sel.value = String(
      Math.max(
        0,
        bestColumn(
          cols.map((c) => c.name),
          part(),
        ),
      ),
    );
    $('#lyrPdfRow').hidden = false;
    useColumn(false);
    return true;
  } catch (e) {
    setStatus('Could not read the lyrics PDF: ' + ((e && e.message) || 'unknown error') + '.', true);
    return false;
  }
}
// a column from the PDF goes straight into use; picking another column replaces it (its rough places are redone)
function useColumn(again) {
  const c = S.pdfCols && S.pdfCols[+$('#lyrPdfCol').value];
  if (!c) return;
  $('#lyrText').value = c.lines.join('\n');
  applyLyricText(again);
  lyrPendingCheck(false);
  setStatus(
    S.lyrics.length +
      ' lines from “' +
      c.name +
      '” are in use' +
      (S.lyrics.some((l) => l.t != null) ? ' and placed roughly' : '') +
      '. Wrong part? Pick another column in the Lyrics editor. The whole table is kept: tap Lyrics sheet to see it.',
  );
}

// ----- "Rebuild sheet from these lines", and back to the PDF's own rows -----
function saveSheet() {
  forgetShapes();
  if (!S.cur || S.cur.libId == null) return;
  saveSoon(S.cur.libId, { sheet: S.sheet });
  unpubMark(S.curPart, curSongName());
}
function sheetChanged() {
  saveSheet();
  renderSheetBtns();
  renderLyrSnap();
  if (sheetIsOpen()) openSheet();
}
function rebuild() {
  if (!S.sheet || !S.lyrics.length) return;
  const rows = fitRows(S.sheet, S.lyrics, part());
  S.sheet.rows0 = S.sheet.rows0 || S.sheet.rows;
  S.sheet.rows = rows;
  sheetChanged();
  setStatus(
    'Lyrics sheet rebuilt: ' +
      S.sheet.rows0.length +
      ' rows from the PDF are now ' +
      rows.length +
      ', following your lines. Changed the lines? Tap Rebuild again.',
  );
}
function restoreRows() {
  if (!S.sheet || !S.sheet.rows0) return;
  S.sheet.rows = S.sheet.rows0;
  delete S.sheet.rows0;
  sheetChanged();
  setStatus('The lyrics sheet is back as it came from the PDF.');
}

export function initSheetPdf() {
  $('#sheetFit').addEventListener('click', rebuild);
  $('#sheetFitUndo').addEventListener('click', restoreRows);
  $('#lyrPdf').addEventListener('change', async (e) => {
    const f = e.target.files && e.target.files[0];
    if (!f) return;
    const ok = await importLyricsPdf(f);
    e.target.value = '';
    showEditor();
    $('#lyrPanel').open = true;
    if (ok && setupActive() && S.lyrics.length) setTimeout(() => setupGo(), 600);
    else setTimeout(() => $('#lyrPanel').scrollIntoView({ block: 'start', behavior: 'smooth' }), 100);
  });
  $('#lyrPdfCol').addEventListener('change', () => useColumn(true));
}
