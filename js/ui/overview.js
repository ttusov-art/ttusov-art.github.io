// The whole song as a small map below the graph: tap or drag to jump.
import { songSections } from './sheet.js';
import { S } from '../state.js';
import { stop, play, updateTime } from './player.js';
import { beatSegs } from '../beat.js';
import { inTake, visTime } from '../time.js';
import { colOf, laneDpr } from './colors.js';
import { draw } from './graph.js';
import { boxOf, evOn, lane, lineLabel, turn } from './lane-box.js';
import { stopGlide } from './flick.js';
import { tapFollow } from './lyric-editor.js';

// ===== song overview bar =====
const ovw = document.getElementById('ovw'),
  og = ovw.getContext('2d');
let ovwDur = 0; // the song length the cached outline was made for
export function drawOverview(t0, t1) {
  const col = colOf,
    dpr = laneDpr(),
    W = S.ovwW || ovw.clientWidth || 300,
    H = 34; // width from the resize watcher: reading it every frame forces the browser to re-lay out the page
  // sideways the map stands beside the graph, the start of the song at the bottom
  const [cw, ch] = (lane.falls ? [H, W] : [W, H]).map((n) => Math.round(n * dpr));
  if (ovw.width !== cw || ovw.height !== ch) {
    ovw.width = cw;
    ovw.height = ch;
    S.ovwImg = null;
    S.stripTok = (S.stripTok || 0) + 1;
  }
  turn(og, dpr, H, W);
  og.clearRect(0, 0, W, H);
  const dur = S.dur || 0;
  if (!dur) return;
  const X = (t) => Math.max(0, Math.min(W, (t / dur) * W));
  // melody outline, cached until the line or the length of the song changes
  if (ovwDur !== dur) S.ovwImg = null;
  ovwDur = dur;
  if (!S.ovwImg && S.tT && S.tM) {
    const c = document.createElement('canvas');
    c.width = Math.round(W * dpr);
    c.height = Math.round(H * dpr);
    const g2 = c.getContext('2d');
    g2.scale(dpr, dpr);
    let lo = 1e9,
      hi = -1e9;
    for (const m of S.tM)
      if (!isNaN(m)) {
        if (m < lo) lo = m;
        if (m > hi) hi = m;
      }
    if (hi >= lo) {
      const mn = new Float32Array(Math.ceil(W)).fill(1e9),
        mx = new Float32Array(Math.ceil(W)).fill(-1e9);
      for (let i = 0; i < S.tT.length; i++) {
        const m = S.tM[i];
        if (isNaN(m)) continue;
        const x = Math.min(mn.length - 1, Math.floor((S.tT[i] / dur) * W));
        if (m < mn[x]) mn[x] = m;
        if (m > mx[x]) mx[x] = m;
      }
      const Y = (m) => H - 5 - ((m - lo) / Math.max(1, hi - lo)) * (H - 12);
      g2.fillStyle = col('--target-edge');
      for (let x = 0; x < mn.length; x++)
        if (mx[x] >= mn[x]) {
          const y1 = Y(mx[x]),
            y2 = Y(mn[x]);
          g2.fillRect(x, y1 - 1, 1, Math.max(2, y2 - y1 + 2));
        }
    }
    S.ovwImg = c;
  }
  // loop
  const L = S.loop;
  if (L.a != null && L.b != null) {
    og.fillStyle = col('--loop');
    og.fillRect(X(L.a), 0, X(L.b) - X(L.a), H);
    og.fillStyle = col('--loop-edge');
    og.fillRect(X(L.a), 0, 1, H);
    og.fillRect(X(L.b) - 1, 0, 1, H);
  }
  if (S.ovwImg) og.drawImage(S.ovwImg, 0, 0, W, H);
  // sections
  const secs = songSections().filter((s) => s.sec);
  og.font = '600 9px ' + col('--font-body');
  let lastX = -99;
  for (const sc of secs) {
    const x = X(sc.t);
    og.fillStyle = col('--lane-c');
    og.fillRect(Math.round(x), 0, 1, H);
    const ab = sc.label
      .split(/\s+/)
      .map((w) => (/^\d+$/.test(w) ? w : w[0]))
      .join('')
      .toUpperCase()
      .slice(0, 4);
    if (x - lastX > 22) {
      og.fillStyle = col('--muted');
      lineLabel(og, ab, x + 2, 2);
      lastX = x;
    }
  }
  // tempo changes
  beatSegs().forEach((s) => {
    if (!s.i) return;
    const x = Math.round(X(s.t0));
    og.fillStyle = col('--accent');
    for (let y = 0; y < H; y += 6) og.fillRect(x, y, 2, 3);
  });
  // an open take: the rest of the song greyed out (3.2.30)
  if (S.study) {
    const a = X(Math.max(0, S.study.song0)),
      b = X(S.study.song1);
    og.fillStyle = col('--veil');
    og.fillRect(0, 0, a, H);
    og.fillRect(b, 0, W - b, H);
  }
  // visible window and playhead
  og.fillStyle = col('--sel');
  og.fillRect(X(t0), 0, Math.max(2, X(t1) - X(t0)), H);
  og.strokeStyle = col('--accent');
  og.lineWidth = 1;
  og.strokeRect(X(t0) + 0.5, 0.5, Math.max(2, X(t1) - X(t0)) - 1, H - 1);
  og.fillStyle = col('--warm');
  og.fillRect(Math.round(X(visTime())) - 1, 0, 2, H);
}
// overview bar: tap or drag to jump anywhere in the song
let ovDrag = null;
function ovTime(e) {
  const r = boxOf(ovw);
  return Math.max(0, Math.min(S.dur, ((e.clientX - r.left) / r.width) * S.dur));
}
// mouse: jumps at once. Thumb: nothing happens until it is clear what you mean — a sideways drag scrubs, a tap jumps,
// and an up or down swipe is left to the page, so landing on the song map while scrolling does not move the song
let ovTouch = null;
function ovStart(e) {
  stopGlide();
  ovDrag = { resume: S.playing };
  if (S.playing) stop();
  try {
    ovw.setPointerCapture(e.pointerId);
  } catch (x) {} // the finger is gone already
  S.pos = inTake(ovTime(e));
  updateTime();
  tapFollow();
  draw();
}

// called once at the start
export function initOverview() {
  new ResizeObserver(() => {
    S.ovwW = lane.falls ? ovw.clientHeight : ovw.clientWidth;
  }).observe(ovw);
  // A click listener makes the map a tap target in Chrome's eyes. Without it, Chrome's touch adjustment moved a tap that
  // landed near the map's lower edge onto the status line below, which does listen for clicks (3.2.9). The work is
  // done by the pointer events below; this listener only says "taps belong here".
  ovw.addEventListener('click', () => {});
  ovw.addEventListener('pointerdown', (ev) => {
    const e = evOn(ovw, ev);
    if (!S.dur || S.review) return;
    if (e.pointerType === 'touch') {
      ovTouch = { id: e.pointerId, x: e.clientX, y: e.clientY };
      return;
    }
    ovStart(e);
    e.preventDefault();
  });
  ovw.addEventListener('pointermove', (ev) => {
    const e = evOn(ovw, ev);
    if (ovTouch && !ovDrag && e.pointerId === ovTouch.id) {
      const dx = Math.abs(e.clientX - ovTouch.x),
        dy = Math.abs(e.clientY - ovTouch.y);
      if (dy > 8 && dy >= dx) {
        ovTouch = null;
        return;
      } // scrolling the page
      if (dx > 8 && dx > dy) {
        ovTouch = null;
        ovStart(e);
      }
      return;
    }
    if (!ovDrag) return;
    S.pos = inTake(ovTime(e));
    updateTime();
    tapFollow();
    draw();
  });
  ovw.addEventListener('pointerup', (ev) => {
    const e = evOn(ovw, ev);
    if (ovTouch && e.pointerId === ovTouch.id) {
      ovTouch = null;
      ovStart(e);
    }
  }); // a tap: jump there
  ['pointerup', 'pointercancel'].forEach((ev) =>
    ovw.addEventListener(ev, () => {
      if (ev === 'pointercancel') ovTouch = null;
      if (!ovDrag) return;
      const r = ovDrag.resume;
      ovDrag = null;
      if (r) play();
    }),
  );
}
