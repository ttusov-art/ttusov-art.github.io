// The still parts of the pitch graph: rows, beat grid and target line, drawn live or from saved pieces.
import { S } from '../state.js';
import { BLACK } from '../lib/pitch.js';
import { beatSegs, beatsIn, hasBars, visDiv, barPos, beatP, beatsPerBar, lineEvery, lineAt } from '../beat.js';
import { colOf } from './colors.js';
import { lane, lineLabel } from './lane-box.js';

// the still parts of the graph (background rows, beat grid, target line) are drawn by these, either straight onto the screen
// or once into a wide hidden picture that is then slid along as the song plays (much less drawing per frame)
export function laneBgDraw(c, xOf, t0, t1, X0, W, h, lo, hi, rh, yOf, now) {
  const col = colOf;
  c.fillStyle = col('--lane-bg');
  c.fillRect(0, 0, W, h);
  for (let m = lo; m <= hi; m++) {
    const pc = ((m % 12) + 12) % 12;
    if (BLACK.includes(pc)) {
      c.fillStyle = col('--lane-black');
      c.fillRect(X0, yOf(m) - rh / 2, W - X0, rh);
    } else if (pc === 0 || pc === 5) {
      c.fillStyle = pc === 0 ? col('--lane-c') : col('--lane-line');
      c.fillRect(X0, Math.round(yOf(m) + rh / 2) - (pc === 0 ? 1 : 0.5), W - X0, pc === 0 ? 1 : 1);
    }
  }
  // seconds grid
  if (S.beat) {
    const vd = visDiv(now),
      showQ = vd === 4,
      cb = col('--beat'),
      ch = col('--halfbeat'),
      bars = hasBars();
    // zoomed out: only bar lines, or every 2nd, 4th … bar, so the lines never crowd (3.2.22)
    const every = lineEvery(Math.abs(xOf(now + beatP(now)) - xOf(now)), beatsPerBar());
    beatsIn(t0, t1, 4, (t, k, s) => {
      const showHalf = vd >= 2,
        x = Math.round(xOf(t)) + 0.5;
      if (x <= X0) return;
      if (k % 4 === 0) {
        if (!lineAt(k / 4, s, every)) return;
        const bar = bars && barPos(k / 4, s) === 0;
        c.fillStyle = cb;
        if (bar) {
          c.globalAlpha = 1;
          c.fillRect(x - 0.5, 0, 2, h);
        } else c.fillRect(x, 0, 1, h);
      } else if (k % 2 === 0) {
        if (showHalf) {
          c.fillStyle = ch;
          c.fillRect(x, 0, 1, h);
        }
      } else if (showQ) {
        c.fillStyle = ch;
        c.globalAlpha = 0.55;
        c.fillRect(x, 0, 1, h);
        c.globalAlpha = 1;
      }
    });
    // tempo changes: a dashed line with the new tempo
    beatSegs().forEach((s) => {
      if (!s.i || s.t0 < t0 || s.t0 > t1) return;
      const x = Math.round(xOf(s.t0)) + 0.5;
      if (x <= X0) return;
      c.save();
      c.strokeStyle = col('--accent');
      c.lineWidth = 2;
      c.setLineDash([5, 4]);
      c.beginPath();
      c.moveTo(x, 0);
      c.lineTo(x, h);
      c.stroke();
      c.restore();
      c.font = '600 11px system-ui,sans-serif';
      c.fillStyle = col('--accent');
      lineLabel(c, Math.round(s.ref.bpm) + ' BPM', x + 4, 3);
    });
  } else {
    c.fillStyle = col('--lane-line');
    for (let s = Math.ceil(t0); s <= t1; s++) {
      const x = Math.round(xOf(s)) + 0.5;
      if (x > X0) c.fillRect(x, 0, 1, h);
    }
  }
}
export function laneTargetDraw(c, xOf, t0, t1, rh, yOf) {
  const col = colOf;
  // target band
  if (S.tT) {
    c.lineCap = 'round';
    c.lineJoin = 'round';
    let a = 0,
      b = S.tT.length - 1;
    while (b - a > 1) {
      const m = (a + b) >> 1;
      if (S.tT[m] < t0 - 0.5) a = m;
      else b = m;
    }
    for (const pass of [0, 1]) {
      c.strokeStyle = pass ? col('--target-edge') : col('--target');
      c.lineWidth = pass ? 2 : Math.max(6, rh * 0.9);
      c.beginPath();
      let pen = false;
      for (let i = a; i < S.tT.length && S.tT[i] <= t1 + 0.5; i++) {
        const m = S.tM[i];
        if (isNaN(m)) {
          pen = false;
          continue;
        }
        const x = xOf(S.tT[i]),
          y = yOf(m);
        if (pen) c.lineTo(x, y);
        else {
          c.moveTo(x, y);
          pen = true;
        }
      }
      c.stroke();
    }
  }
}
// the song is cut into tiles one screen wide; each is drawn once and reused. Only a tile that is needed now is drawn at once;
// the next one ahead is drawn in a quiet frame, one at a time, so there is never a long pause for drawing
const LTILES = { key: '', span: 0, map: new Map() };
function laneTile(k, lay, v) {
  const { h, dpr, lo, hi, rh, yOf, now, pps } = v;
  const id = k + lay;
  let t = LTILES.map.get(id);
  if (t) return t;
  const span = LTILES.span,
    a = k * span,
    Wc = Math.ceil(span * pps) + 2,
    cv = document.createElement('canvas');
  cv.width = Math.ceil(Wc * dpr);
  cv.height = Math.round(h * dpr);
  const c = cv.getContext('2d');
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  const xs = (t) => (t - a) * pps;
  // the background starts 60 px early: a tempo label from the piece before runs on into this one
  if (lay === 'b') laneBgDraw(c, xs, a - Math.max(1.5, 60 / pps), a + span + 0.3, -9999, Wc, h, lo, hi, rh, yOf, now);
  else laneTargetDraw(c, xs, a - 0.3, a + span + 0.3, rh, yOf);
  t = { cv, a, w: cv.width / dpr };
  LTILES.map.set(id, t);
  return t;
}
// lay: 'b' = the background, 't' = the target line; v: what draw() in graph.js worked out
export function laneTiles(g, lay, v) {
  const { w, h, dpr, lo, hi, xOf, now, t0, t1 } = v;
  const key = [
    w,
    h,
    dpr,
    lo,
    hi,
    S.win,
    S.tT && S.tT.length,
    S.stripTok || 0,
    S.beat ? JSON.stringify(S.beat) : '',
    visDiv(now),
    S.dur,
    lane.falls, // the words in a piece are written for one way only
  ].join('|');
  if (key !== LTILES.key) {
    LTILES.key = key;
    LTILES.span = t1 - t0;
    LTILES.map.clear();
  }
  const span = LTILES.span,
    k0 = Math.floor(t0 / span),
    k1 = Math.floor(t1 / span);
  g.save();
  g.beginPath();
  g.rect(lane.label, 0, w - lane.label, h);
  g.clip();
  for (let k = k0; k <= k1; k++) {
    const t = laneTile(k, lay, v);
    g.drawImage(t.cv, Math.round(xOf(t.a)), 0, t.w, h);
  }
  g.restore();
  if (lay === 't') {
    // after both layers: draw at most one tile ahead, and forget tiles far behind
    for (const kk of [k1 + 1, k1 + 2]) {
      let made = false;
      for (const L of ['b', 't'])
        if (!LTILES.map.has(kk + L)) {
          laneTile(kk, L, v);
          made = true;
          break;
        }
      if (made) break;
    }
    if (LTILES.map.size > 16)
      for (const id of [...LTILES.map.keys()]) {
        const kk = parseInt(id, 10);
        if (kk < k0 - 1 || kk > k1 + 3) LTILES.map.delete(id);
      }
  }
}
