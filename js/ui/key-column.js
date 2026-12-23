// The keys left of the pitch graph: tap or slide to hear notes, two fingers for fewer or more rows, ▲ ▼ to move the range.
import { S, $, app } from '../state.js';
import { m2f } from '../lib/pitch.js';
import { voiceOn, voiceOff, keyVol } from '../sound.js';
import { canvas, draw, laneNoteAt } from './graph.js';
import { boxOf, lane } from './lane-box.js';
import { fallKeyAt } from './fall-keys.js';
import { setStatus } from './messages.js';
import { saveSoon } from './edits.js';
import { fillSelWith, noteOnLineTo } from './note-editor.js';

// ===== notes: one at a time, sounding while held =====
export function keyNoteOn(m) {
  keyNoteOff(true);
  S.key = voiceOn(m, S.keySound, S.limiter, keyVol());
  S.kbNote = m;
  draw();
}
export function keyNoteOff(quick) {
  const k = S.key;
  if (!k) return;
  S.key = null;
  S.kbNote = null;
  voiceOff(k, quick);
  draw();
}
// while the Target box is held during playback, the sound follows the target line (a temporary guide tone)
export function keyFollow(m) {
  const k = S.key,
    c = S.ctx;
  if (m == null) {
    if (k && !k.rest) {
      k.env.gain.cancelScheduledValues(c.currentTime);
      k.env.gain.setTargetAtTime(0, c.currentTime, 0.03);
      k.rest = true;
      S.kbNote = null;
    }
    return;
  }
  if (!k) {
    keyNoteOn(m);
    return;
  }
  if (m === k.m && !k.rest) return;
  if (S.keySound !== 'tone') {
    keyNoteOn(m);
    return;
  }
  const t = c.currentTime;
  k.oscs[0].frequency.setTargetAtTime(m2f(m), t, k.rest ? 0.001 : 0.015);
  k.env.gain.cancelScheduledValues(t);
  k.env.gain.setTargetAtTime(0.8, t, 0.01);
  k.rest = false;
  k.m = m;
  S.kbNote = m;
}

// ===== the range of notes on screen =====
function setViewRange(lo, hi) {
  const span = Math.max(8, Math.min(60, hi - lo)),
    low = Math.max(21, Math.min(108 - span, Math.round(lo)));
  S.view = { lo: low, hi: low + span };
  S.viewManual = true;
  draw();
}
function saveView() {
  if (S.cur && S.cur.libId != null) saveSoon(S.cur.libId, { view: S.viewManual ? { ...S.view } : null });
}

// ===== fingers on the keys =====
let kb = null; // { pts: finger → y, moved: the range was changed, and how it was when the fingers came down }
function kbStart() {
  const v = [...kb.pts.values()],
    rect = boxOf(canvas);
  kb.lo0 = S.view.lo;
  kb.hi0 = S.view.hi;
  kb.rh0 = (rect.height - 8) / (S.view.hi - S.view.lo + 1);
  kb.top = rect.top;
  if (v.length < 2) return;
  kb.d0 = Math.max(20, Math.abs(v[0] - v[1]));
  const mid = (v[0] + v[1]) / 2;
  kb.c0 = kb.hi0 + 0.5 - (mid - kb.top - 4) / kb.rh0; // the note between the fingers stays there
}
export const keysHeld = () => !!kb;
const keyAt = (e) => (lane.falls ? fallKeyAt(e.clientX, e.clientY) : laneNoteAt(e.clientY));
// a finger comes down; free = no other finger is on the graph. true = it belongs to the keys
export function keysDown(e, free) {
  if (!kb && !(free && e.clientX - boxOf(canvas).left < lane.label)) return false;
  const first = !kb;
  if (first) kb = { pts: new Map(), moved: false };
  kb.pts.set(e.pointerId, e.clientY);
  kbStart();
  canvas.setPointerCapture(e.pointerId);
  e.preventDefault();
  S.kbTip = true; // the note's name beside the finger (graph-keys.js)
  if (first) keyNoteOn(keyAt(e));
  else keyNoteOff(true);
  return true;
}
export function keysMove(e) {
  if (!kb || !kb.pts.has(e.pointerId)) return false;
  kb.pts.set(e.pointerId, e.clientY);
  const v = [...kb.pts.values()];
  if (v.length === 1) {
    // sliding over the keys plays each key you pass (the ▲ ▼ buttons move the range)
    const m = keyAt(e);
    if (S.key && m !== S.kbNote) keyNoteOn(m);
    return true;
  }
  kb.moved = true;
  keyNoteOff(true);
  const d = Math.max(20, Math.abs(v[0] - v[1])),
    span = Math.max(8, Math.min(60, Math.round(((kb.hi0 - kb.lo0 + 1) * kb.d0) / d) - 1)),
    rh = (boxOf(canvas).height - 8) / (span + 1),
    hi = kb.c0 - 0.5 + ((v[0] + v[1]) / 2 - kb.top - 4) / rh;
  setViewRange(Math.round(hi) - span, Math.round(hi));
  return true;
}
export function keysUp(e) {
  if (!kb || !kb.pts.has(e.pointerId)) return false;
  kb.pts.delete(e.pointerId);
  if (kb.pts.size) {
    kbStart();
    return true;
  }
  const lastNote = S.kbNote,
    moved = kb.moved;
  S.kbTip = false;
  keyNoteOff();
  kb = null;
  if (moved) saveView();
  else if (S.editMode && lastNote != null) {
    if (S.sel) fillSelWith(lastNote);
    else if (lane.falls) noteOnLineTo(lastNote);
  }
  return true;
}
// the mouse wheel over the keys moves the range; with Ctrl it shows more or fewer notes
export function keysWheel(e) {
  if (e.clientX - boxOf(canvas).left >= lane.label) return false;
  const { lo, hi } = S.view;
  if (e.ctrlKey) {
    const span = Math.round((hi - lo) * Math.exp(e.deltaY * 0.01)),
      low = Math.round((lo + hi) / 2 - span / 2);
    setViewRange(low, low + span);
  } else {
    const rows = Math.sign(e.deltaY) * Math.max(1, Math.round(Math.abs(e.deltaY) / 60));
    setViewRange(lo - rows, hi - rows);
  }
  saveView();
  return true;
}

// called once at the start
export function initKeyColumn() {
  // ▲ ▼: one semitone per tap; hold to keep moving
  for (const [id, dir] of [
    ['kbUp', 1],
    ['kbDown', -1],
  ]) {
    const b = $('#' + id);
    let wait = null,
      repeat = null;
    const step = () => setViewRange(S.view.lo + dir, S.view.hi + dir);
    const end = () => {
      if (!wait && !repeat) return;
      clearTimeout(wait);
      clearInterval(repeat);
      wait = repeat = null;
      saveView();
    };
    b.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      b.setPointerCapture(e.pointerId);
      step();
      wait = setTimeout(() => {
        repeat = setInterval(step, 90);
      }, 380);
    });
    for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(ev, end);
    b.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      e.preventDefault();
      e.stopPropagation();
      step();
      saveView();
    });
    b.addEventListener(
      'touchstart',
      (e) => {
        if (e.cancelable) e.preventDefault();
      },
      { passive: false },
    );
  }
  $('#kbAuto').addEventListener('click', () => {
    S.viewManual = false;
    app.computeView();
    draw();
    saveView();
    setStatus('Note range set back to automatic.');
  });
}
