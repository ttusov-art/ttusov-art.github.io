// Editing the pitch line by hand: the selection, changing notes, Cut, Reset and the loop on a selection.
import { S, $, app } from '../state.js';
import { stop } from './player.js';
import { updateLoopUI } from './loop.js';
import { idxAt, targetAt } from '../target.js';
import { visTime } from '../time.js';
import { draw } from './graph.js';
import { segAt, snapStep, snapT } from '../beat.js';
import { noteName, median } from '../lib/pitch.js';
import { fmtT1 } from '../lib/format.js';
import { setStatus } from './messages.js';
import { pushUndo, targetEdited, paintRedo } from './edits.js';
import { repHide } from './repeats.js';
import { noteAround } from '../lib/onsets.js';
import { newOnsets } from '../timing.js';

export function selRange() {
  if (!S.sel || !S.tT) return null;
  const a = Math.min(S.sel.a, S.sel.b),
    b = Math.max(S.sel.a, S.sel.b);
  let i0 = -1,
    i1 = -1;
  for (let i = 0; i < S.tT.length; i++) {
    const t = S.tT[i];
    if (t >= a && t <= b) {
      if (i0 < 0) i0 = i;
      i1 = i;
    }
  }
  return i0 < 0 ? null : { a, b, i0, i1 };
}
function voicedIn(r) {
  const v = [];
  for (let i = r.i0; i <= r.i1; i++) if (!isNaN(S.tM[i])) v.push(S.tM[i]);
  return v;
}
export function updateSelInfo() {
  {
    const c = document.getElementById('edClearSel');
    if (c) c.disabled = !S.sel;
  }
  const el = $('#selInfo');
  if (!el) return;
  const r = selRange();
  ['edFill', 'edUp', 'edDown', 'edOctUp', 'edOctDown', 'edDel', 'edLoop'].forEach((id) => ($('#' + id).disabled = !r));
  $('#edUndo').disabled = !S.undo || !S.undo.length;
  {
    const b = $('#edReset');
    if (!b.dataset.armed) {
      b.textContent = resetLabel();
      b.title = r
        ? 'Bring back the original pitch line in the selection'
        : 'Bring back the original pitch line for the whole song';
    }
  }
  if (!r) {
    $('#edChip').textContent = '';
    el.textContent = matchMedia('(pointer:fine)').matches
      ? 'Right-drag (or middle-drag) across the graph to select a section, or right-click to select one beat. Click plays and pauses; drag to move along the song.'
      : 'Long-press the graph to select a beat; keep holding and drag to select more; hold inside a selection to clear it. Tap plays and pauses, drag moves along the song.';
    return;
  }
  const v = voicedIn(r),
    m = v.length ? Math.round(median(v)) : null;
  const fm = fillNote(r, v);
  // the short form on the graph (phone): the time, and the note Fill would write
  $('#edChip').textContent = fmtT1(r.a) + '–' + fmtT1(r.b) + (fm != null ? ' · ' + noteName(fm) : '');
  el.innerHTML =
    `Selected <b>${fmtT1(r.a)}–${fmtT1(r.b)}</b> · ${m != null ? 'mostly <b>' + noteName(m) + '</b>' : 'no sung pitch'}` +
    (fm != null ? ` · Fill makes the whole selection <b>${noteName(fm)}</b>` : '') +
    ' · or tap a key on the left to set the note. Drag the edges to change the selection.';
}
export function computeViewKeep() {
  if (S.viewManual) return;
  app.computeView(true);
}
// note used by Fill: the selection's own note if it has one, otherwise the row where the drag started
function fillNote(r, v) {
  v = v || voicedIn(r);
  if (v.length) return Math.round(median(v));
  if (S.sel && S.sel.m != null) return S.sel.m;
  return null;
}
export function fillSelWith(m) {
  const r = selRange();
  if (!r) return;
  pushUndo();
  for (let i = r.i0; i <= r.i1; i++) S.tM[i] = m;
  S.sel.m = m;
  targetEdited(
    'Selection ' +
      fmtT1(r.a) +
      '–' +
      fmtT1(r.b) +
      ' set to ' +
      noteName(m) +
      '. Tap another key to change it, or Undo.',
  );
}
// A key without a selection, on a phone held sideways (3.14.0, Tõnis's idea): the whole note on the orange line (its key is lit) becomes
// that key's note, also the part that has gone behind the keys. Only while the song stands still: a finger is always a little late.
// Trying another key right after changes the same note again and stays one step for Undo, even when it had become as high as its neighbour.
let tried = null; // { i0, i1, before }: the note changed last, and the line before it (on top of the undo list)
export function noteOnLineTo(m) {
  if (S.playing || S.review || !S.tT || !S.tT.length || isNaN(targetAt(visTime()))) return;
  const i = idxAt(visTime()),
    again = tried && S.undo[S.undo.length - 1] === tried.before && i >= tried.i0 && i <= tried.i1,
    r = again ? tried : noteAround(S.tT, S.tM, i);
  if (!r || S.tM.subarray(r.i0, r.i1 + 1).every((v) => v === m)) return;
  if (again) {
    repHide(); // it asked about the note before this one
    S.repSeen = null;
  } else {
    pushUndo();
    tried = { i0: r.i0, i1: r.i1, before: S.undo[S.undo.length - 1] };
  }
  S.tM.fill(m, r.i0, r.i1 + 1);
  targetEdited('Note ' + fmtT1(S.tT[r.i0]) + '–' + fmtT1(S.tT[r.i1]) + ' set to ' + noteName(m) + '. Tap another key to change it, or Undo.');
}
export function edFill() {
  const r = selRange();
  if (!r) return;
  const m = fillNote(r);
  if (m == null) {
    setStatus('Drag along the row of the note you want, then tap Fill.', true);
    return;
  }
  pushUndo();
  for (let i = r.i0; i <= r.i1; i++) S.tM[i] = m;
  targetEdited('Filled ' + fmtT1(r.a) + '–' + fmtT1(r.b) + ' with ' + noteName(m) + '. Use ▲ / ▼ to change the note.');
}
export function edShift(d) {
  const r = selRange();
  if (!r) return;
  if (!voicedIn(r).length) return;
  pushUndo();
  for (let i = r.i0; i <= r.i1; i++) if (!isNaN(S.tM[i])) S.tM[i] += d;
  targetEdited();
}
export function edRemove() {
  const r = selRange();
  if (!r) return;
  pushUndo();
  for (let i = r.i0; i <= r.i1; i++) S.tM[i] = NaN;
  targetEdited('Removed the target in the selection.');
}
// a new key stroke inside a held note: a short (50 ms) break just before the playhead (on the beat grid);
// the guide tone strikes again there and the timing score counts a new note. On an existing break it joins the notes again.
const SPLIT_N = 5;
export function splitAtPlayhead() {
  if (!S.tT || !S.tT.length) {
    setStatus('Load a song first.', true);
    return;
  }
  if (S.playing) stop();
  const t = snapT(S.pos),
    M = S.tM,
    n = M.length,
    i = idxAt(t);
  // a short break near the playhead → join it
  for (let a = Math.max(1, i - SPLIT_N - 3); a <= Math.min(n - 2, i + 3); a++) {
    if (isNaN(M[a]) && !isNaN(M[a - 1])) {
      let b = a;
      while (b < n && isNaN(M[b]) && b - a <= SPLIT_N + 1) b++;
      if (
        b < n &&
        !isNaN(M[b]) &&
        b - a <= SPLIT_N + 1 &&
        Math.abs(M[a - 1] - M[b]) < 0.6 &&
        a <= i + 1 &&
        b >= i - 1
      ) {
        pushUndo();
        for (let k = a; k < b; k++) M[k] = M[a - 1];
        targetEdited('Notes joined: one held note again at ' + fmtT1(t) + '.');
        return;
      }
    }
  }
  const a = i - SPLIT_N;
  if (a < 1 || i >= n || isNaN(M[i]) || isNaN(M[a - 1])) {
    setStatus('Put the playhead inside a held note (where the line continues) to start a new note there.', true);
    return;
  }
  for (let k = a; k < i; k++)
    if (isNaN(M[k])) {
      setStatus('There is already a break here.', true);
      return;
    }
  pushUndo();
  for (let k = a; k < i; k++) M[k] = NaN;
  targetEdited('New note at ' + fmtT1(t) + ': the held note is struck again here. Tap ✂ Cut again to join.');
}
function resetLabel() {
  return selRange() ? 'Reset selection' : 'Reset to original';
}
export function edReset(btn) {
  const r = selRange();
  if (r) {
    // only the selected stretch goes back to the original line
    pushUndo();
    for (let i = r.i0; i <= r.i1; i++) S.tM[i] = S.tMorig[i];
    targetEdited('The selection ' + fmtT1(r.a) + '–' + fmtT1(r.b) + ' is back to the original pitch line.');
    return;
  }
  if (!btn.dataset.armed) {
    btn.dataset.armed = '1';
    btn.textContent = 'Tap again to reset everything';
    setTimeout(() => {
      if (btn.dataset.armed) {
        delete btn.dataset.armed;
        btn.textContent = resetLabel();
      }
    }, 4000);
    return;
  }
  delete btn.dataset.armed;
  btn.textContent = resetLabel();
  pushUndo();
  S.tM = Float32Array.from(S.tMorig);
  targetEdited('The whole target line is back to the original.');
}
export function edLoop() {
  const r = selRange();
  if (!r) return;
  S.loop.a = Math.round(r.a * 10) / 10;
  S.loop.b = Math.round(Math.max(r.b, r.a + 0.5) * 10) / 10;
  S.loop.on = true;
  $('#loopOn').checked = true;
  S.passes = [];
  S.tPasses = [];
  S.ghost = [];
  updateLoopUI();
  draw();
  setStatus('Loop set to the selection. Press Play.');
}
// with Snap on, a tap selects the one beat under the finger (beat line to the next beat line)
export function selectBeatAt(t, m, half) {
  const sg = segAt(t),
    P = snapStep(t) || sg.P,
    a = Math.max(sg.t0, sg.off + Math.floor((t - sg.off) / P + 1e-6) * P);
  S.sel = { a: Math.max(0, a), b: Math.min(a + P, sg.t1), m };
  updateSelInfo();
  draw();
}
export function selectFragmentAt(t) {
  if (!S.tT) return;
  let k = -1,
    bd = 1e9;
  for (let i = 0; i < S.tT.length; i++) {
    if (isNaN(S.tM[i])) continue;
    const d = Math.abs(S.tT[i] - t);
    if (d < bd) {
      bd = d;
      k = i;
    }
  }
  if (k < 0 || bd > 0.4) {
    const m = S.sel && S.sel.m;
    S.sel = { a: t - 0.25, b: t + 0.25, m };
    updateSelInfo();
    draw();
    return;
  }
  let a = k,
    b = k;
  while (a > 0 && !isNaN(S.tM[a - 1]) && S.tT[a] - S.tT[a - 1] < 0.1) a--;
  while (b < S.tT.length - 1 && !isNaN(S.tM[b + 1]) && S.tT[b + 1] - S.tT[b] < 0.1) b++;
  S.sel = { a: S.tT[a], b: S.tT[b] };
  updateSelInfo();
  draw();
}

// a new target line (a song opened, a recording analysed): its editor starts afresh, the pictures and note starts are made again
export function setTarget(times, midis, orig) {
  S.ovwImg = null;
  S.stripTok = (S.stripTok || 0) + 1;
  S.tT = times;
  S.tM = midis;
  newOnsets();
  S.tMorig = orig && orig.length === midis.length ? new Float32Array(orig) : Float32Array.from(midis);
  S.undo = [];
  S.redo = [];
  paintRedo();
  S.sel = null;
  updateSelInfo();
  S.viewManual = false;
  app.computeView();
}
