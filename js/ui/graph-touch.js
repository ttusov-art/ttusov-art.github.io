// Fingers, mouse and wheel on the pitch graph. What a press turns into is decided in onDown(); onMove() and onUp() carry on.
//   tap: play or pause (not when it closes a pop-up or menu over the graph, or catches a flick: then it only stops the movement) · drag sideways: move in the song (fast: it glides on) · drag up or down: scroll the page
//   two fingers: zoom · hold: set the loop, or select in the editor · handles: loop ends, edges of the selection, lyric labels
//   right or middle mouse button in the editor: select
import { S, $ } from '../state.js';
import { stop, play, seek, updateTime } from './player.js';
import { holdLoopPoint, updateLoopUI } from './loop.js';
import { fmtT1 } from '../lib/format.js';
import { segAt, snapStep, snapT, visDiv } from '../beat.js';
import { inTake, songTime, visTime } from '../time.js';
import { canvas, draw, headAt, laneNoteAt, laneTimeAt, setWin, winKey } from './graph.js';
import { boxOf, evOn, lane } from './lane-box.js';
import { keysDown, keysHeld, keysMove, keysUp, keysWheel } from './key-column.js';
import { catchGlide, pageDrag, startGlide, startPageFling, stopPageFling } from './flick.js';
import { setStatus } from './messages.js';
import { updateSelInfo, selectBeatAt, selectFragmentAt } from './note-editor.js';
import { undoPush, lyrChanged } from './edits.js';
import { lyrT, tapFollow, timingTried } from './lyric-editor.js';
import { repCheckTime } from './repeats.js';

let drag = null; // what one finger or the mouse is doing
let pinch = null; // two fingers: how far apart they were, and the zoom and place at that moment
const touchPts = new Map(); // fingers on the graph: id → { x, y }
// a press that only closes a pop-up or menu lying over the graph does nothing else: no play or pause, no drag (3.2.40)
const POPS = ['sndPop', 'spdPop', 'secMenu', 'pracMenu', 'guideMenu'];
let eaten = null; // the pointer whose press closed one
const popOpen = () =>
  POPS.some((id) => {
    const el = document.getElementById(id);
    return el && !el.hidden;
  });

const pinchDist = () => {
  const v = [...touchPts.values()];
  return Math.max(20, Math.hypot(v[0].x - v[1].x, v[0].y - v[1].y));
}; // fingers apart in any direction: sideways, up-down or diagonal
const pinchMid = () => {
  const v = [...touchPts.values()];
  return (v[0].x + v[1].x) / 2;
};
const pxPerSec = () => (boxOf(canvas).width - lane.label) / S.win;
const buzz = (ms) => {
  try {
    navigator.vibrate && navigator.vibrate(ms);
  } catch (e) {}
};
function goTo(t) {
  S.pos = inTake(Math.max(0, Math.min(S.dur, t)));
  updateTime();
  tapFollow();
  draw();
}
const clearRuns = () => {
  S.passes = [];
  S.tPasses = [];
  S.ghost = [];
};

// ===== hold in the editor: select =====
// On empty lane: that beat (keep holding and drag to select more). Outside a selection: extend it to here.
// Inside the selection: clear it. Once the selection has been edited, a hold outside starts a new one.
// Returns the anchor for dragging after the press.
function beatSpan(t) {
  const sg = S.beat ? segAt(t) : null,
    P = sg ? sg.P / visDiv(t) : 0.5,
    a = sg ? Math.max(sg.t0, sg.off + Math.floor((t - sg.off) / P + 1e-6) * P) : Math.floor(t / P) * P;
  return { a: Math.max(0, a), b: Math.min(S.dur, a + P) };
}
function editHold(t, clientY) {
  buzz(25);
  const m = laneNoteAt(clientY),
    sp = beatSpan(t);
  if (S.sel) {
    const a = Math.min(S.sel.a, S.sel.b),
      b = Math.max(S.sel.a, S.sel.b);
    if (t >= a && t <= b && b - a > 0.01) {
      S.sel = null;
      updateSelInfo();
      draw();
      setStatus('Selection cleared.');
      return null;
    } // hold inside the selection: clear it (as with the loop)
    if ((t < a || t > b) && !S.selEdited) return select(Math.min(a, sp.a), Math.max(b, sp.b), S.sel.m);
  }
  S.selEdited = false; // after an edit, a hold outside starts a new selection
  return select(sp.a, sp.b, m);
}
function select(a, b, m) {
  S.sel = { a, b, m };
  updateSelInfo();
  draw();
  return { a, b, m };
}
function sweepSel(an, t) {
  const sp = beatSpan(t);
  select(Math.min(an.a, sp.a), Math.max(an.b, sp.b), an.m);
}

// ===== lyric labels: drag to another time (while editing or timing) =====
function lyricHitAt(e) {
  if (!(S.tap || S.editMode) || !S.lyrHits || !S.lyrHits.length) return null;
  const r = boxOf(canvas),
    x = e.clientX - r.left,
    y = e.clientY - r.top;
  if (x < lane.label) return null; // on the keys: the words beside them (or above, sideways) must not catch it (3.14.0)
  let best = null,
    bd = 1e9;
  for (const hb of S.lyrHits) {
    const d = Math.abs(x - hb.x);
    if (y <= hb.y1 && x >= hb.x - 12 && x <= hb.x1 && d < bd) {
      bd = d;
      best = hb;
    }
  }
  return best;
}
function grabLyric(e) {
  const hit = touchPts.size === 0 && !keysHeld() ? lyricHitAt(e) : null;
  if (!hit) return false;
  const timed = (l) => l.t != null,
    prev = S.lyrics.slice(0, hit.i).filter(timed).pop(),
    next = S.lyrics.slice(hit.i + 1).find(timed);
  timingTried();
  S.lyrDrag = {
    id: e.pointerId,
    i: hit.i,
    x0: e.clientX,
    t0: S.lyrics[hit.i].t,
    min: prev ? prev.t + 0.05 : 0,
    max: next ? next.t - 0.05 : S.dur,
  };
  canvas.setPointerCapture(e.pointerId);
  e.preventDefault();
  draw();
  return true;
}
function moveLyric(e) {
  const d = S.lyrDrag;
  let t = lyrT(d.t0 + (e.clientX - d.x0) / pxPerSec());
  if (t < d.min) t = lyrT(d.min + snapStep());
  if (t > d.max) t = lyrT(d.max - snapStep());
  if (t >= d.min && t <= d.max) S.lyrics[d.i].t = t;
  draw();
}
function dropLyric() {
  const d = S.lyrDrag,
    L = S.lyrics[d.i];
  S.lyrDrag = null;
  if (L.t !== d.t0) {
    if (!S.tap && d.t0 != null) setTimeout(() => repCheckTime(d.i, L.t - d.t0), 0);
    if (S.tap) {
      S.tap.hist.push({ i: d.i, t: d.t0, cleared: [], moved: true, back: S.tap.i });
      $('#lyrUndo').disabled = false;
    } else {
      undoPush({ lyr: d.i, t: d.t0 });
      updateSelInfo();
    }
    setStatus('“' + L.text + '” moved to ' + fmtT1(L.t) + '.');
  }
  lyrChanged();
}

// ===== loop handles: the tabs half way up the A and B lines =====
function grabLoop(e) {
  if (S.study || (S.loop.a == null && S.loop.b == null)) return false;
  const mouse = e.pointerType === 'mouse',
    r = boxOf(canvas),
    x = e.clientX - r.left,
    y = e.clientY - r.top,
    now = visTime(),
    headX = headAt(r.width),
    away = (t) => (t != null ? Math.abs(x - (headX + (t - now) * pxPerSec())) : 1e9);
  if (Math.abs(y - r.height / 2) > (mouse ? 18 : 34)) return false;
  const da = away(S.loop.a),
    db = away(S.loop.b);
  if (Math.min(da, db) > (mouse ? 10 : 20)) return false;
  e.preventDefault();
  touchPts.delete(e.pointerId);
  drag = { id: e.pointerId, loopEdge: da <= db ? 'a' : 'b', a0: S.loop.a, b0: S.loop.b };
  canvas.setPointerCapture(e.pointerId);
  return true;
}
// move A or B (snaps to the grid)
function loopEdgeSet(d, clientX) {
  const t = Math.round(snapT(laneTimeAt(clientX)) * 100) / 100,
    L = S.loop;
  if (d.loopEdge === 'a') L.a = Math.max(0, Math.min(t, L.b != null ? L.b - 0.5 : S.dur));
  else L.b = Math.min(S.dur, Math.max(t, L.a != null ? L.a + 0.5 : 0));
  d.moved = true;
  updateLoopUI();
  draw();
}
// holding a handle near (or past) the left or right edge pans the graph, faster the further out, and the handle rides along
function loopEdgePan(ts) {
  const d = drag;
  if (!d || !d.loopEdge) return;
  const r = boxOf(canvas),
    x = d.lx - r.left,
    Z = 44;
  let v = 0;
  if (x < lane.label + Z) v = -(lane.label + Z - x) / Z;
  else if (x > r.width - Z) v = (x - (r.width - Z)) / Z;
  v = Math.max(-2.5, Math.min(2.5, v));
  const dt = d.panT ? Math.min(0.05, (ts - d.panT) / 1000) : 0;
  d.panT = ts;
  if (!v) {
    d.panRaf = 0;
    d.panT = 0;
    return;
  }
  if (S.playing) {
    d.resume = true;
    stop();
  } // the graph can only be moved while the song stands still; playback carries on when you let go
  const np = inTake(Math.max(0, Math.min(S.dur, S.pos + v * S.win * 0.9 * dt)));
  if (np !== S.pos) {
    S.pos = np;
    updateTime();
  }
  loopEdgeSet(d, d.lx);
  d.panRaf = requestAnimationFrame(loopEdgePan);
}
function moveLoop(e) {
  drag.lx = e.clientX;
  loopEdgeSet(drag, e.clientX);
  if (!drag.panRaf) drag.panRaf = requestAnimationFrame(loopEdgePan);
}
function dropLoop(e) {
  const d = drag,
    L = S.loop;
  drag = null;
  touchPts.delete(e.pointerId);
  if (d.panRaf) cancelAnimationFrame(d.panRaf);
  if (d.moved && (L.a !== d.a0 || L.b !== d.b0)) {
    clearRuns();
    updateLoopUI();
    setStatus('Loop ' + (L.a != null ? fmtT1(L.a) : 'start') + ' – ' + (L.b != null ? fmtT1(L.b) : 'end') + '.');
  }
  draw();
  if (d.resume) play();
}

// ===== edges of the selection: make it bigger or smaller =====
function grabSelection(e) {
  if (!S.editMode || !S.sel) return false;
  const t = laneTimeAt(e.clientX),
    a = Math.min(S.sel.a, S.sel.b),
    b = Math.max(S.sel.a, S.sel.b),
    tol = (e.pointerType === 'mouse' ? 8 : 16) / pxPerSec(),
    edge = Math.abs(t - a) <= tol ? 'a' : Math.abs(t - b) <= tol ? 'b' : null;
  if (edge) S.selEdited = false;
  if (!edge || b - a <= 0.05) return false;
  drag = { id: e.pointerId, stretch: edge, a0: a, b0: b };
  canvas.setPointerCapture(e.pointerId);
  return true;
}
function moveSelection(e) {
  const d = drag,
    t = snapT(laneTimeAt(e.clientX)),
    least = Math.max(0.05, snapStep(t) || 0.1);
  let a = d.a0,
    b = d.b0;
  if (d.stretch === 'a') a = Math.max(0, Math.min(t, d.b0 - least));
  else b = Math.min(S.dur, Math.max(t, d.a0 + least));
  if (a === d.a1 && b === d.b1) return;
  d.a1 = a;
  d.b1 = b;
  select(a, b, S.sel && S.sel.m);
}

// ===== two fingers: zoom =====
function startPinch(e) {
  if (drag && drag.scroll) {
    drag.scroll = false;
    drag.moved = true;
  }
  pinch = { d0: pinchDist(), win0: S.win, mid0: pinchMid(), pos0: S.pos };
  if (drag) {
    clearTimeout(drag.timer);
    drag.moved = true;
    drag.pinch = true;
    if (drag.edit && drag.sel0 !== undefined) S.sel = drag.sel0;
  }
  canvas.setPointerCapture(e.pointerId);
  draw();
}
function movePinch() {
  setWin((pinch.win0 * pinch.d0) / pinchDist(), false);
  if (!S.playing && !S.review) goTo(pinch.pos0 - (pinchMid() - pinch.mid0) / pxPerSec());
}

// the last finger is gone; a song that was playing when the first finger moved plays on
function endPinch() {
  const resume = drag && drag.resume;
  drag = null;
  draw();
  if (resume) play();
}

// ===== one finger or the left mouse button: tap, drag, flick, hold =====
function startDrag(e) {
  const glide = catchGlide(),
    fling = stopPageFling();
  const d = {
    caught: !!glide || fling, // this press stopped a flick: letting go changes nothing else, a drag goes on as usual (3.16.3)
    resume: !!glide && glide.resume,
    x: e.clientX,
    y0: e.clientY,
    sy0: e.screenY,
    pos: S.pos,
    moved: false,
    isMouse: e.pointerType === 'mouse',
    long: false, // held long enough to select or to set the loop
    t: laneTimeAt(e.clientX),
    samples: [[e.timeStamp, e.clientX]], // the event's own time: when the finger was there, not when this code ran
  };
  drag = d;
  canvas.setPointerCapture(e.pointerId);
  if (d.caught) return; // and holding it still sets no loop and selects nothing
  d.timer = setTimeout(() => {
    if (drag !== d || d.moved) return;
    d.long = true;
    if (S.editMode) d.sweep = editHold(d.t, e.clientY);
    else if (!S.study) holdLoopPoint(d.t); // an open take has no loop (3.2.34)
  }, 550);
}
function moveDrag(e) {
  const d = drag;
  if (d.scroll) {
    pageDrag(d, e.screenY);
    return;
  }
  const dx = Math.abs(e.clientX - d.x);
  if (!d.isMouse && !d.moved && !d.long && !d.sweep) {
    const dy = Math.abs(e.clientY - d.y0);
    if (dy > 9 && dy > 1.4 * dx) {
      d.scroll = true;
      clearTimeout(d.timer);
      d.sy = d.sy0;
      d.ys = [];
      pageDrag(d, e.screenY);
      return;
    }
    if (dx <= 6) return; // a finger is never quite still
  }
  if (!d.moved && dx > 6) {
    d.moved = true;
    clearTimeout(d.timer);
    if (S.playing && !S.review && !d.long) {
      stop(); // the song waits while you move it
      d.resume = true;
      d.pos = S.pos;
      d.x = e.clientX;
    }
  }
  if (d.sweep) {
    sweepSel(d.sweep, laneTimeAt(e.clientX));
    return;
  }
  d.samples.push([e.timeStamp, e.clientX]);
  if (d.samples.length > 8) d.samples.shift();
  if (d.long || !d.moved || S.playing || S.review) return;
  goTo(d.pos - (e.clientX - d.x) / pxPerSec());
}
// how fast the finger was when it left, in pixels per ms. Measured with the events' own times (end: when it left),
// so a busy moment on the phone, when this code runs late, does not make a quick flick look slow (3.1.14).
function flickSpeed(d, end) {
  const recent = d.samples.filter((x) => end - x[0] < 90);
  if (recent.length < 2) return 0;
  const a = recent[0],
    b = recent[recent.length - 1];
  return (b[1] - a[1]) / Math.max(1, b[0] - a[0]);
}
function dropDrag(tapped, end) {
  const d = drag;
  drag = null;
  clearTimeout(d.timer);
  if (!d.isMouse && d.moved && !d.long && !S.review) {
    const v = flickSpeed(d, end); // touch only; a mouse drag stops where you let go
    if (Math.abs(v) > 0.6) {
      startGlide((-v * 1000) / pxPerSec(), !!d.resume);
      return;
    }
  }
  if (d.resume) play();
  else if (d.long) {
    if (d.sweep) updateSelInfo();
  } else if (tapped && !d.moved && !d.caught) {
    if (S.playing || S.review) stop();
    else play();
  }
}

// ===== right or middle mouse button in the editor: select =====
function startSelect(e) {
  e.preventDefault();
  const t = laneTimeAt(e.clientX);
  drag = { edit: true, x: e.clientX, t0: t, sel0: S.sel };
  S.sel = { a: snapT(t), b: snapT(t), m: laneNoteAt(e.clientY) };
  canvas.setPointerCapture(e.pointerId);
  draw();
}
function moveSelect(e) {
  if (!S.sel) return; // Esc cleared it on the way
  S.sel.b = snapT(laneTimeAt(e.clientX));
  updateSelInfo();
  draw();
}
function dropSelect(e, released) {
  const d = drag;
  if (!released || Math.abs(e.clientX - d.x) >= 6) updateSelInfo();
  else if (S.beat && S.snap) selectBeatAt(d.t0, S.sel && S.sel.m, true);
  else selectFragmentAt(d.t0);
  drag = null;
}

// ===== which of these it is =====
// a handle or a lyric label belongs to the finger that took it; other fingers wait until it is let go
const held = () => S.lyrDrag || (drag && (drag.loopEdge || drag.stretch) ? drag : null);
function onDown(e) {
  if (eaten === e.pointerId) return;
  if (held()) return;
  if (grabLyric(e) || keysDown(e, touchPts.size === 0)) return;
  touchPts.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (touchPts.size === 2) startPinch(e);
  if (touchPts.size >= 2) return;
  if (grabLoop(e) || grabSelection(e)) return;
  if (S.editMode && e.pointerType === 'mouse' && e.button !== 0) startSelect(e);
  else startDrag(e);
}
function onMove(e) {
  if (eaten === e.pointerId) return;
  if (held() && held().id !== e.pointerId) return;
  if (drag && drag.loopEdge) return moveLoop(e);
  if (drag && drag.stretch) return moveSelection(e);
  if (S.lyrDrag) return moveLyric(e);
  if (keysMove(e)) return;
  if (touchPts.has(e.pointerId)) touchPts.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pinch && touchPts.size >= 2) return movePinch();
  if (!drag || drag.pinch) return;
  if (drag.edit) moveSelect(e);
  else moveDrag(e);
}
function onUp(e) {
  if (eaten === e.pointerId) {
    eaten = null;
    return;
  }
  if (held() && held().id !== e.pointerId) return;
  if (drag && drag.loopEdge) return dropLoop(e);
  if (drag && drag.stretch) {
    drag = null;
    touchPts.delete(e.pointerId);
    updateSelInfo();
    draw();
    return;
  }
  if (S.lyrDrag) return dropLyric();
  if (keysUp(e)) return;
  touchPts.delete(e.pointerId);
  if (drag && drag.scroll) {
    const d = drag;
    drag = null;
    startPageFling(d);
    if (d.resume) play();
    return;
  }
  if (pinch) {
    if (touchPts.size < 2) {
      pinch = null;
      try {
        localStorage.setItem(winKey(), String(S.win));
      } catch (x) {}
    }
    if (touchPts.size === 0) endPinch();
    return;
  }
  if (!drag) return;
  if (drag.pinch) {
    if (touchPts.size === 0) endPinch();
    return;
  }
  const released = e.type === 'pointerup';
  if (drag.edit) dropSelect(e, released);
  else dropDrag(released, e.timeStamp);
}

// ===== wheel and trackpad =====
let wheelAcc = 0,
  wheelTimer = null;
function onWheel(e) {
  e.preventDefault();
  if (keysWheel(e)) return;
  // Ctrl + wheel pans left / right (like Ctrl + arrows); a trackpad pinch also reports Ctrl, with small fractional steps, and keeps zooming
  const padPinch = e.ctrlKey && e.deltaMode === 0 && Math.abs(e.deltaY) < 10 && !Number.isInteger(e.deltaY),
    sideways = (e.ctrlKey && !padPinch) || Math.abs(e.deltaX) > Math.abs(e.deltaY),
    secs = (e.deltaX || e.deltaY) / pxPerSec();
  if (!sideways) setWin(S.win * Math.exp(e.deltaY * 0.0015), true);
  else if (S.playing && !S.review) {
    // while playing: one jump when the wheel stands still
    wheelAcc += secs;
    clearTimeout(wheelTimer);
    wheelTimer = setTimeout(() => {
      const d = wheelAcc;
      wheelAcc = 0;
      if (S.playing) seek(songTime() + d);
    }, 120);
  } else if (!S.review) goTo(S.pos + secs);
}

// called once at the start
export function initGraphTouch() {
  // on window, with capture: this runs before the pop-ups' own listeners (on document) close them
  window.addEventListener(
    'pointerdown',
    (e) => {
      eaten = e.target === canvas && popOpen() ? e.pointerId : null;
    },
    true,
  );
  // sideways, "x = time" is up and down on the screen: evOn() gives each event its place in the graph's own directions
  const on = (type, run, options) => canvas.addEventListener(type, (e) => run(evOn(canvas, e)), options);
  on('pointerdown', onDown);
  on('pointermove', onMove);
  on('pointerup', onUp);
  on('pointercancel', onUp);
  on('wheel', onWheel, { passive: false });
  window.addEventListener('touchstart', stopPageFling, { passive: true });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  for (const ev of ['mousedown', 'auxclick'])
    canvas.addEventListener(ev, (e) => {
      if (e.button === 1) e.preventDefault(); // no autoscroll on middle click
    });
  // stop the phone's own long-press buzz and menus on the graph (the app's own buzz still works)
  canvas.addEventListener(
    'touchstart',
    (e) => {
      if (e.cancelable) e.preventDefault();
    },
    { passive: false },
  );
}
