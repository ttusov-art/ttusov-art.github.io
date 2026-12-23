// The pitch graph: the target line, your voice, the loop, the selection, lyrics and the keys on the left.
import { S, $, app } from '../state.js';
import { LABELW } from '../beat.js';
import { boxOf, lane, turn, words } from './lane-box.js';
import { visTime } from '../time.js';
import { lowerOnset } from '../target.js';
import { colOf, colReset, laneDpr } from './colors.js';
import { laneBgDraw, laneTargetDraw, laneTiles } from './graph-tiles.js';
import { drawKeys } from './graph-keys.js';
import { drawOverview } from './overview.js';
import { drawSug } from './review.js';
import { updateLyricBar } from './lyric-editor.js';

export const canvas = $('#lane'),
  g = canvas.getContext('2d');
// The graph takes the room the rest of the tab leaves, so Play and the tabs at the bottom are in sight without
// scrolling (3.2.2). Long extras below it (the check-up's report, your recordings, the editors' panels) don't count:
// they may scroll. In Listen the sound row (Voice, Backing, Tone, Click) is an extra too: it is used less, so it sits
// just behind the see-through bar, where it shows and invites a scroll (3.2.5).
// Never smaller than LANE_MIN (the notes stay readable), never above LANE_MAX.
const LANE_MIN = 220;
const LANE_MAX = 1000; // 3.2.26: grows on tall phones (it stopped at 460 and left an empty strip); this only keeps a big monitor sane
const EXTRAS = '#result, #takesPanel, #lyrPanel, #pitchTools, #endTip, #edLyrBox';
const EXTRAS_LISTEN = EXTRAS + ', .lane-foot';

function laneH() {
  if (lane.falls) return canvas.parentElement.clientHeight; // the page is as high as the screen, the graph takes its place (css/fall.css)
  const now = canvas.getBoundingClientRect().height;
  const sel = S.mode === 'listen' ? EXTRAS_LISTEN : EXTRAS;
  let extras = 0;
  for (const el of document.querySelectorAll(sel)) {
    if (el.parentElement.closest(sel)) continue; // inside another extra: already counted
    extras += el.getBoundingClientRect().height;
  }
  // the whole page without the graph and the extras; the body's bottom padding already makes room for the dock.
  // The body's own height, not the page's scrollHeight: that is never less than the screen, so the graph could not grow back
  const rest = document.body.offsetHeight - now - extras;
  return Math.round(Math.max(LANE_MIN, Math.min(window.innerHeight - rest, LANE_MAX)));
}
// In Listen and Practise the notes end at the keys. The Editor keeps the last moment in sight between the playhead and the keys:
// you hear a wrong note, pause, and it is still there to select, or to cut at the playhead. As high as the row of buttons
// above the keys (css/fall.css), so the playhead runs between two rows and never through a button.
const PAST = 47;
let rangeFor = 0; // the width the automatic note range was made for; 0 = upright, where it does not depend on it
export function size() {
  const dpr = laneDpr(),
    w = canvas.clientWidth || canvas.parentElement.clientWidth,
    h = laneH();
  if (lane.falls) {
    lane.label = Math.round(Math.max(44, Math.min(60, h * 0.19))); // the piano's height
    lane.head = S.mode === 'editor' ? Math.min(0.3, PAST / (h - lane.label)) : 0;
    document.body.style.setProperty('--keys-h', lane.label + 'px');
  }
  S.laneCW = lane.falls ? h - lane.label + LABELW : canvas.clientWidth || 0; // how long time runs on screen, for beat.js
  canvas.style.height = h + 'px';
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  const wide = lane.falls ? w : 0;
  if (wide === rangeFor) return;
  rangeFor = wide;
  if (!S.viewManual) app.computeView(); // a range you set yourself stays
}
// something above or below the graph changed height (a tab, the lyrics bar, the status line, the phone turned):
// fit the graph again, once per frame at most, and only when it really changes (redrawing the tiles costs time)
let fitting = 0;
function refit() {
  if (fitting) return;
  fitting = requestAnimationFrame(() => {
    fitting = 0;
    if (Math.abs(laneH() - canvas.getBoundingClientRect().height) < 2) return;
    size();
    draw();
  });
}
export function laneNoteAt(clientY) {
  const rect = boxOf(canvas),
    { lo, hi } = S.view,
    rh = (rect.height - 8) / (hi - lo + 1);
  return Math.max(lo, Math.min(hi, Math.round(hi + 0.5 - (clientY - rect.top - 4) / rh)));
}
// where the playhead stands on a graph that is w long
export const headAt = (w) => lane.label + (w - lane.label) * lane.head;
export function laneTimeAt(clientX) {
  const rect = boxOf(canvas),
    pps = (rect.width - lane.label) / S.win;
  return visTime() + (clientX - rect.left - headAt(rect.width)) / pps;
}
// lyric labels on the graph: shortened to fit, remembered so it isn't measured letter by letter every frame
const LYRFIT = new Map();
function lyrFit(g, text, room) {
  const key = g.font + '|' + text + '|' + Math.floor(room / 6);
  let r = LYRFIT.get(key);
  if (r) return r;
  let t = text;
  while (t.length > 1 && g.measureText(t).width > room) t = t.slice(0, -2) + '…';
  r = { t, w: g.measureText(t).width };
  if (LYRFIT.size > 3000) LYRFIT.clear();
  LYRFIT.set(key, r);
  return r;
}
// the loop: shaded between A and B, with handles to drag
function drawLoop(v) {
  const { w, h, xOf } = v;
  const L = S.loop;
  if (!S.study && (L.a != null || L.b != null)) {
    const xa = L.a != null ? xOf(L.a) : lane.label,
      xb = L.b != null ? xOf(L.b) : w;
    if (L.a != null && L.b != null) {
      g.fillStyle = colOf('--loop');
      g.fillRect(Math.max(lane.label, xa), 0, Math.max(0, Math.min(w, xb) - Math.max(lane.label, xa)), h);
    }
    g.fillStyle = colOf('--loop-edge');
    g.font = '600 11px ' + colOf('--font-mono');
    g.textAlign = 'left';
    g.textBaseline = 'top';
    // grab handles half way up the A and B lines (easy to reach with a thumb): drag them to make the loop longer or shorter
    const gy = Math.round(h / 2 - 13),
      grip = (x, lab) => {
        const hx = Math.round(x);
        g.fillStyle = colOf('--loop-edge');
        g.fillRect(hx - (lab === 'B' ? 1 : 0), 0, 1.5, h);
        g.beginPath();
        if (g.roundRect) g.roundRect(hx - 7, gy, 14, 26, 5);
        else g.rect(hx - 7, gy, 14, 26);
        g.fill();
        g.fillStyle = colOf('--surface');
        g.fillRect(hx - 2.5, gy + 7, 1.2, 12);
        g.fillRect(hx + 1.3, gy + 7, 1.2, 12);
        g.fillStyle = colOf('--loop-edge');
        if (lane.falls) {
          g.textAlign = 'center';
          g.textBaseline = 'middle';
          words(g, lab, hx + (lab === 'A' ? -16 : 16), h / 2);
          g.textBaseline = 'top';
        } else if (lab === 'A') {
          g.textAlign = 'right';
          g.fillText(lab, hx - 10, gy + 7);
          g.textAlign = 'left';
        } else g.fillText(lab, hx + 10, gy + 7);
      };
    if (L.a != null && xa >= lane.label - 7 && xa <= w + 7) grip(xa, 'A');
    if (L.b != null && xb >= lane.label - 7 && xb <= w + 7) grip(xb, 'B');
  }
}
// the editor's selection, with handles to stretch it
function drawSelection(v) {
  const { w, h, xOf } = v;
  if (S.editMode && S.sel) {
    const a = Math.min(S.sel.a, S.sel.b),
      b = Math.max(S.sel.a, S.sel.b),
      xa = Math.max(lane.label, xOf(a)),
      xb = Math.min(w, xOf(b));
    if (xb > xa) {
      g.fillStyle = colOf('--sel');
      g.fillRect(xa, 0, xb - xa, h);
      g.fillStyle = colOf('--accent');
      g.fillRect(Math.round(xa), 0, 1, h);
      g.fillRect(Math.round(xb), 0, 1, h);
      // stretch handles at the middle of each edge
      const hy = h / 2 - 18;
      [
        [xOf(a), xa],
        [xOf(b), xb],
      ].forEach(([xr, xc]) => {
        if (xr < lane.label || xr > w) return;
        g.fillStyle = colOf('--accent');
        g.beginPath();
        g.roundRect ? g.roundRect(Math.round(xr) - 4, hy, 9, 36, 4) : g.rect(Math.round(xr) - 4, hy, 9, 36);
        g.fill();
        g.fillStyle = colOf('--accent-ink');
        g.fillRect(Math.round(xr) - 1, hy + 10, 1, 16);
        g.fillRect(Math.round(xr) + 1, hy + 10, 1, 16);
      });
    }
  }
}
// the line as it was before any edit, dashed
function drawOriginal(v) {
  const { xOf, yOf, t0, t1 } = v;
  if (S.editMode && S.tMorig && S.tT) {
    g.strokeStyle = colOf('--orig');
    g.lineWidth = 1.2;
    g.setLineDash([3, 3]);
    g.beginPath();
    let pen = false;
    let a0 = 0,
      b0 = S.tT.length - 1;
    while (b0 - a0 > 1) {
      const m = (a0 + b0) >> 1;
      if (S.tT[m] < t0 - 0.5) a0 = m;
      else b0 = m;
    }
    for (let i = a0; i < S.tT.length && S.tT[i] <= t1 + 0.5; i++) {
      const m = S.tMorig[i];
      if (isNaN(m)) {
        pen = false;
        continue;
      }
      const x = xOf(S.tT[i]),
        y = yOf(m);
      if (pen) g.lineTo(x, y);
      else {
        g.moveTo(x, y);
        pen = true;
      }
    }
    g.stroke();
    g.setLineDash([]);
  }
}
// note starts: faint ticks ahead, coloured markers once scored
function drawOnsets(v) {
  const { rh, xOf, yOf, t0, t1 } = v;
  if (S.onsets.length) {
    const gcol = { good: colOf('--good'), near: colOf('--near'), off: colOf('--off') };
    g.textAlign = 'center';
    g.textBaseline = 'bottom';
    g.font = '600 11px ' + colOf('--font-mono');
    for (let k = lowerOnset(t0 - 0.2); k < S.onsets.length && S.onsets[k].t <= t1; k++) {
      const o = S.onsets[k],
        x = xOf(o.t),
        y = yOf(o.m),
        r = S.tim.res.get(k);
      if (x < lane.label) continue;
      if (r && !trailShown()) {
        if (S.timMarks !== 'off') {
          g.fillStyle = colOf('--lane-c');
          g.fillRect(Math.round(x), y - rh * 0.9, 1.5, rh * 1.8);
        }
        continue;
      } // while the song plays: no timing verdicts either, like your line
      if (!r) {
        if (S.timMarks === 'off') continue;
        g.fillStyle = colOf('--lane-c');
        g.fillRect(Math.round(x), y - rh * 0.9, 1.5, rh * 1.8);
        continue;
      }
      if (S.timMarks === 'off') {
        continue;
      }
      if (S.timMarks === 'gentle') {
        const yy = y - rh * 0.9 - 4;
        g.beginPath();
        g.arc(x, yy, 2.6, 0, Math.PI * 2);
        if (r.g === 'good') {
          g.fillStyle = gcol.good;
          g.globalAlpha = 0.75;
          g.fill();
        } else {
          g.strokeStyle = gcol.near;
          g.globalAlpha = 0.55;
          g.lineWidth = 1.3;
          g.stroke();
        }
        g.globalAlpha = 1;
        continue;
      }
      g.fillStyle = gcol[r.g];
      g.fillRect(Math.round(x) - 1, y - rh * 1.3, 3, rh * 2.6);
      if (r.g !== 'good') {
        const lab = r.off === null ? '×' : (r.off > 0 ? '+' : '−') + Math.round(Math.abs(r.off) * 1000);
        if (lane.falls) {
          g.textAlign = 'left';
          g.textBaseline = 'middle';
        }
        words(g, lab, x, y - rh * 1.4);
      }
    }
  }
}
// Your sung line (3.2.26, Tõnis's wish): while the song plays only the dot at the playhead shows, so you sing by ear;
// once it stops, the whole line is there to look at (and while you listen to a recording). It is always recorded.
// This replaces the old on/off switch (pc-trail, key L).
export const trailShown = () => !S.playing || !!S.review;
// your voice, and faintly the loop pass before
function drawVoice(v) {
  const { xOf, yOf, t0, t1 } = v;
  const trailOn = trailShown();
  // previous loop pass (faint)
  if (trailOn && !S.study && S.ghost.length) {
    g.strokeStyle = colOf('--ghost');
    g.lineWidth = 3;
    g.lineCap = 'round';
    let pv = null;
    for (const p of S.ghost) {
      if (isNaN(p.m) || p.t < t0 - 0.2 || p.t > t1) {
        pv = null;
        continue;
      }
      if (pv && p.t - pv.t < 0.12 && Math.abs(p.m - pv.m) < 1.5) {
        g.beginPath();
        g.moveTo(xOf(pv.t), yOf(pv.m));
        g.lineTo(xOf(p.t), yOf(p.m));
        g.stroke();
      }
      pv = p;
    }
  }
  // your line
  g.lineWidth = 3;
  g.lineCap = 'round';
  const colors = { good: colOf('--good'), near: colOf('--near'), off: colOf('--off'), none: colOf('--you-idle') };
  let prev = null;
  for (const p of !trailOn ? [] : S.review ? S.review.take.pts : S.study ? S.study.pts : S.pts) {
    if (p.t < t0 - 0.2 || p.t > t1) {
      prev = null;
      continue;
    }
    if (isNaN(p.m)) {
      prev = null;
      continue;
    }
    if (prev && p.t - prev.t < 0.12 && Math.abs(p.m - prev.m) < 1.5) {
      g.strokeStyle = colors[p.c || 'none'];
      g.beginPath();
      g.moveTo(xOf(prev.t), yOf(prev.m));
      g.lineTo(xOf(p.t), yOf(p.m));
      g.stroke();
    }
    prev = p;
  }
}
// where each lyric line starts, with its words: only while editing or timing, to drag them (otherwise the lyrics bar shows them, 3.2.14).
// Upright the labels stand in a row at the top edge. When the notes fall they stand at the right edge, each just above its
// line, and the words are read as usual. S.lyrHits: where a finger finds each one (x to x1 along the time, down to y1)
const TICK = 22;
const OVER_KEYS = 46; // the row of pitch buttons, and Done editing: their height and place in css/fall.css
const UNDER_DONE = 44;
function drawLyrics(v) {
  const { w, h, xOf } = v;
  S.lyrHits = []; // also emptied when none are shown
  if (!S.lyrShow || !S.lyrics.length || !(S.editMode || S.tap)) return;
  g.font = '500 12px ' + colOf('--font-body');
  g.textBaseline = 'bottom';
  const timed = S.lyrics.filter((l) => l.t != null),
    // when the notes fall, Done editing and the pitch buttons stand at the right edge too: no words under them
    low = lane.falls && S.editMode && S.sel ? lane.label + OVER_KEYS : 0,
    high = lane.falls && S.editMode ? w - UNDER_DONE : Infinity;
  for (let k = 0; k < timed.length; k++) {
    const L = timed[k],
      i = S.lyrics.indexOf(L),
      x = xOf(L.t);
    if (x > w || x < lane.label - (lane.falls ? w : 400)) continue;
    const drag = S.lyrDrag && S.lyrics[S.lyrDrag.i] === L;
    if (x >= lane.label) {
      g.fillStyle = colOf(drag ? '--accent' : '--loop-edge');
      g.fillRect(Math.round(x) - 1, 0, 2, TICK);
    }
    const xn = k + 1 < timed.length ? xOf(timed[k + 1].t) : w,
      x0 = Math.max(lane.label + 2, x), // the line you are in keeps its words at the edge
      room = lane.falls ? xn - x0 : Math.min(w, xn) - x - 10;
    if (room < 24) {
      if (x >= lane.label || !lane.falls) S.lyrHits.push({ i, x, x1: x + 10, y1: 30 });
      continue;
    }
    if (x0 < low || x0 + 20 > high) continue;
    // the box of the words: 17 high and as wide as they are, or the other way round when the notes fall
    const { t: text, w: tw } = lyrFit(g, L.text, lane.falls ? h * 0.4 : room - 8),
      box = lane.falls ? [x0 + 3, 3, 17, tw + 8] : [x0 + 3, 3, tw + 8, 17];
    g.fillStyle = colOf('--lyr-bg');
    g.fillRect(...box);
    if (drag) {
      g.strokeStyle = colOf('--accent');
      g.lineWidth = 1.5;
      g.strokeRect(box[0] + 0.5, box[1] + 0.5, box[2] - 1, box[3] - 1);
    }
    g.fillStyle = colOf('--fg');
    g.textAlign = lane.falls ? 'right' : 'left';
    words(g, text, x0 + (lane.falls ? 5 : 7), lane.falls ? 7 : 17);
    S.lyrHits.push(lane.falls ? { i, x, x1: x0 + 32, y1: tw + 20 } : { i, x, x1: x0 + tw + 11, y1: 30 });
  }
}
export function draw() {
  const dpr = laneDpr(),
    W = canvas.width / dpr,
    H = canvas.height / dpr,
    // w: along the time, h: along the notes, whichever way the graph lies
    w = lane.falls ? H : W,
    h = lane.falls ? W : H;
  turn(g, dpr, W, H);
  const { lo, hi } = S.view,
    rh = (h - 8) / (hi - lo + 1),
    yOf = (m) => 4 + (hi + 0.5 - m) * rh;
  const now = visTime(),
    pps = (w - lane.label) / S.win,
    headX = headAt(w),
    xOf = (t) => headX + (t - now) * pps;
  const t0 = now - (headX - lane.label) / pps,
    t1 = now + (w - headX) / pps;
  // what every part needs: size, rows (lo to hi, rh high), time shown (t0 to t1, pps pixels a second), and where a time or note is
  const v = { w, h, dpr, lo, hi, rh, yOf, now, pps, headX, xOf, t0, t1 };
  const saved = !S.editMode && !S.sug && !S.tap && !S.noStrip && !!S.tT && S.dur > 0; // editing redraws everything live, so every change shows at once
  if (saved) {
    g.fillStyle = colOf('--lane-bg');
    g.fillRect(0, 0, w, h);
    laneTiles(g, 'b', v);
  } else laneBgDraw(g, xOf, t0, t1, lane.label, w, h, lo, hi, rh, yOf, now);
  drawLoop(v);
  drawSelection(v);
  drawOriginal(v);
  if (saved) laneTiles(g, 't', v);
  else laneTargetDraw(g, xOf, t0, t1, rh, yOf);
  drawOnsets(v);
  drawVoice(v);
  drawSug(g, xOf, yOf, w, h, colOf);
  drawLyrics(v);
  drawVeil(v);
  updateLyricBar(now);
  drawOverview(t0, t1);
  // playhead
  g.fillStyle = colOf('--warm');
  g.fillRect(Math.round(headX) - 1, 0, 2, h);
  drawKeys(g, v);
}

// an open take (S.study): the song before and after it is greyed out (3.2.30)
function drawVeil(v) {
  const k = S.study;
  if (!k) return;
  const { xOf, w, h } = v,
    a = Math.max(lane.label, Math.min(w, xOf(Math.max(0, k.song0)))),
    b = Math.max(lane.label, Math.min(w, xOf(k.song1)));
  g.fillStyle = colOf('--veil');
  if (a > lane.label) g.fillRect(lane.label, 0, a - lane.label, h);
  if (b < w) g.fillRect(b, 0, w - b, h);
}

// sideways has its own zoom
export const winKey = () => (lane.falls ? 'pc-win-fall' : 'pc-win');
// zoom: how many seconds of the song are on screen
export function setWin(w, save) {
  S.win = Math.max(0.5, Math.min(30, w));
  $('#zoom').value = String(Math.round(S.win * 2) / 2);
  $('#zoomV').textContent =
    (S.win < 10 ? S.win.toFixed(S.win < 2 ? 2 : 1).replace(/\.?0+$/, '') : Math.round(S.win)) + ' s';
  draw();
  if (save) {
    try {
      localStorage.setItem(winKey(), String(S.win));
    } catch (x) {}
  }
}

// called once at the start
export function initGraph() {
  new ResizeObserver(() => {
    size();
    draw();
  }).observe(canvas);
  new ResizeObserver(refit).observe($('.wrap'));
  new ResizeObserver(refit).observe($('#dock'));
  new ResizeObserver(refit).observe($('.lane-wrap')); // sideways: the lyrics bar comes and goes
  window.addEventListener('resize', refit);
  window.addEventListener('themechange', () => {
    colReset();
    draw();
  });
}
