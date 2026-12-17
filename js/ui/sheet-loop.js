// Phrases in the lyrics sheet: previous and next, holding a line to loop it, the frame around the loop, and the bookmark button.
import { addBookmark } from './bookmarks.js';
import { S, $ } from '../state.js';
import { seek } from './player.js';
import { loopActive, loopStart, updateLoopUI } from './loop.js';
import { draw } from './graph.js';
import { setStatus } from './messages.js';
import { songTime } from '../time.js';
import { fmtT } from '../lib/format.js';
import { sheetFollow } from './sheet.js';

const lines = () => [...document.querySelectorAll('#sheetTable td.tap')];
const hasLoop = () => S.loop.a != null && S.loop.b != null && S.loop.b - S.loop.a >= 0.5;
const round = (t) => Math.round(t * 100) / 100;
const buzz = (ms) => {
  try {
    navigator.vibrate && navigator.vibrate(ms);
  } catch (e) {}
};
// the loop changed: the passes sung so far belong to the old one
function forgetPasses() {
  S.passes = [];
  S.tPasses = [];
  S.ghost = [];
}
function setLoop(a, b) {
  S.loop.a = a;
  S.loop.b = b;
  S.loop.on = a != null;
  $('#loopOn').checked = S.loop.on;
}

// the timed lines of your part in singing order; without your column on the screen: the lyric lines themselves
function phrases() {
  const onSheet = lines()
      .map((td) => ({ a: +td.dataset.a, b: +td.dataset.b }))
      .filter((x) => isFinite(x.a)),
    list = onSheet.length ? onSheet : S.lyrics.filter((l) => l.t != null).map((l) => ({ a: l.t, b: null }));
  return list.sort((x, y) => x.a - y.a);
}
function phraseGo(dir) {
  const P = phrases();
  if (!P.length) {
    setStatus('No timed lines to jump between yet.', true);
    return;
  }
  const lead = S.playing ? 0.6 : 0,
    t = songTime();
  let k = -1;
  P.forEach((p, i) => {
    if (p.a <= t + lead + 0.05) k = i;
  });
  // back: to the start of this phrase, or the one before if you are at its start
  let j = Math.min(P.length - 1, k + 1);
  if (dir < 0) j = k < 0 ? 0 : t - P[k].a > 1.5 ? k : Math.max(0, k - 1);
  const to = P[j].a;
  if (S.loop.on && S.loop.a != null && (to < S.loop.a || to > S.loop.b)) {
    setLoop(null, null);
    updateLoopUI();
  }
  seek(Math.max(0, to - lead));
  sheetFollow(true);
}
// a phrase ends a moment after its line, at the latest where the next one starts
function phraseEnd(p, P) {
  const next = P.find((x) => x.a > p.a + 0.05);
  let b = p.b > p.a ? p.b + 0.3 : next ? next.a : p.a + 8;
  if (next && b > next.a) b = next.a;
  return Math.min(S.dur, round(b));
}
function loopPhrase(p) {
  setLoop(Math.max(0, round(p.a)), phraseEnd(p, phrases()));
  forgetPasses();
  updateLoopUI();
  seek(loopStart());
  draw();
}

// ----- the lines inside the loop get a light tint, and a frame with the loop's times on a small tab -----
export function sheetLoopMark() {
  const on = hasLoop();
  lines().forEach((td) => {
    const a = +td.dataset.a;
    td.classList.toggle('inloop', on && isFinite(a) && a >= S.loop.a - 0.05 && a < S.loop.b - 0.05);
  });
  drawFrame();
}
function drawFrame() {
  const body = $('.sheet-body'),
    inside = [...document.querySelectorAll('#sheetTable td.inloop')].filter((td) => td.offsetParent);
  let box = body.querySelector('.sheet-loop');
  if (!inside.length) {
    if (box) box.hidden = true; // nothing looped, or the sheet is closed
    return;
  }
  if (!box) {
    box = document.createElement('div');
    box.className = 'sheet-loop';
    box.innerHTML =
      '<span></span><div class="sl-h top" role="slider" aria-label="Loop start: drag up or down"></div><div class="sl-h bot" role="slider" aria-label="Loop end: drag up or down"></div>';
    body.appendChild(box);
    frameHandle(box.querySelector('.top'), 'a');
    frameHandle(box.querySelector('.bot'), 'b');
  }
  const R = inside.map((td) => td.getBoundingClientRect()),
    br = body.getBoundingClientRect(),
    l = Math.min(...R.map((q) => q.left)),
    t = Math.min(...R.map((q) => q.top)),
    r = Math.max(...R.map((q) => q.right)),
    b = Math.max(...R.map((q) => q.bottom)),
    P = 4;
  box.hidden = false;
  Object.assign(box.style, {
    left: l - br.left + body.scrollLeft - P + 'px',
    top: t - br.top + body.scrollTop - P + 'px',
    width: r - l + 2 * P + 'px',
    height: b - t + 2 * P + 'px',
  });
  box.firstChild.textContent = '↻ ' + fmtT(S.loop.a) + '–' + fmtT(S.loop.b);
}
// drag the frame's top or bottom handle to take in more lines or fewer; near the edge of the sheet it scrolls along
function frameHandle(h, edge) {
  const body = $('.sheet-body');
  let d = null; // the drag: { y, moved, raf }
  const lineAt = (y) => {
    let best = null,
      near = 1e9;
    lines().forEach((td) => {
      if (!td.offsetParent || !isFinite(+td.dataset.a)) return;
      const q = td.getBoundingClientRect(),
        dist = y < q.top ? q.top - y : y > q.bottom ? y - q.bottom : 0;
      if (dist < near) {
        near = dist;
        best = td;
      }
    });
    return best;
  };
  const apply = () => {
    const td = lineAt(d.y);
    if (!td) return;
    const L = S.loop,
      p = { a: +td.dataset.a, b: +td.dataset.b },
      to = edge === 'a' ? round(p.a) : phraseEnd(p, phrases());
    if (to === L[edge] || !(edge === 'a' ? to < L.b - 0.5 : to > L.a + 0.5)) return;
    L[edge] = to;
    d.moved = true;
    updateLoopUI();
    draw();
  };
  const tick = () => {
    if (!d) return;
    const r = body.getBoundingClientRect(),
      Z = 50;
    let v = 0;
    if (d.y < r.top + Z) v = d.y - (r.top + Z);
    else if (d.y > r.bottom - Z) v = d.y - (r.bottom - Z);
    if (v) {
      body.scrollTop += Math.max(-25, Math.min(25, v * 0.35));
      apply();
    }
    d.raf = requestAnimationFrame(tick);
  };
  h.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    e.stopPropagation();
    h.setPointerCapture(e.pointerId);
    d = { y: e.clientY, moved: false, raf: requestAnimationFrame(tick) };
    buzz(10);
  });
  h.addEventListener('pointermove', (e) => {
    if (!d) return;
    d.y = e.clientY;
    apply();
  });
  const end = () => {
    if (!d) return;
    cancelAnimationFrame(d.raf);
    const moved = d.moved;
    d = null;
    if (!moved) return;
    forgetPasses();
    if (!S.playing) seek(loopStart());
    setStatus('Looping ' + fmtT(S.loop.a) + '–' + fmtT(S.loop.b) + '.');
  };
  h.addEventListener('pointerup', end);
  h.addEventListener('pointercancel', end);
}

// holding a line, no questions asked: with no loop it loops that line; outside the loop it stretches the loop to it
// (a section of several lines); inside the loop it stops looping. The bookmark button saves the loop.
function holdLine(td) {
  const p = { a: +td.dataset.a, b: +td.dataset.b },
    L = S.loop;
  buzz(25);
  if (hasLoop() && p.a >= L.a - 0.05 && p.a < L.b - 0.05) {
    setLoop(null, null);
    forgetPasses();
    updateLoopUI();
    draw();
    setStatus('Loop cleared.');
    return;
  }
  if (hasLoop()) {
    setLoop(Math.min(L.a, round(p.a)), Math.max(L.b, phraseEnd(p, phrases())));
    forgetPasses();
    updateLoopUI();
    if (!S.playing) seek(loopStart());
    draw();
  } else loopPhrase(p);
  setStatus('Looping ' + fmtT(L.a) + '–' + fmtT(L.b) + '. Long-press inside the loop to stop.');
}
// without a loop the phrase you are in is looped first, so the bookmark has a start and an end
function sheetBookmark() {
  if (!loopActive()) {
    const P = phrases(),
      t = songTime(),
      p = P.filter((x) => x.a <= t + 0.05).pop() || P[0];
    if (p) loopPhrase(p);
  }
  return addBookmark();
}

export function initSheetLoop() {
  $('#sheetPrevPh').addEventListener('click', () => phraseGo(-1));
  $('#sheetNextPh').addEventListener('click', () => phraseGo(1));
  $('#sheetBm').addEventListener('click', sheetBookmark);
  const table = $('#sheetTable');
  // line heights change with shapes, text size and screen width: keep the frame on the lines
  if (window.ResizeObserver) requestAnimationFrame(() => new ResizeObserver(drawFrame).observe(table));

  let press = null; // a finger on a line: { td, x, y, fired, timer }
  const cancel = () => {
    if (!press || press.fired) return;
    clearTimeout(press.timer);
    press = null;
  };
  table.addEventListener('contextmenu', (e) => {
    if (e.target.closest('td.tap')) e.preventDefault();
  });
  table.addEventListener('pointerdown', (e) => {
    const td = e.target.closest('td.tap');
    if (!td || e.button > 0) return;
    cancel();
    const me = { td, x: e.clientX, y: e.clientY, fired: false };
    me.timer = setTimeout(() => {
      if (press !== me) return;
      me.fired = true;
      holdLine(td);
    }, 550);
    press = me;
  });
  table.addEventListener('pointermove', (e) => {
    if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 10) cancel();
  });
  table.addEventListener('pointerup', cancel);
  table.addEventListener('pointercancel', cancel);
  $('.sheet-body').addEventListener('scroll', cancel, { passive: true });
  // a long press is not also a tap
  table.addEventListener(
    'click',
    (e) => {
      if (!press || !press.fired) return;
      e.stopImmediatePropagation();
      e.preventDefault();
      press = null;
    },
    true,
  );
}
