// The piano under the falling notes (a phone held sideways, 3.10.0). At the back every key is as wide as its row of the graph,
// so a note lands exactly on its key; at the front the white keys are equally wide, as on a real piano.
import { S } from '../state.js';
import { BLACK, noteName } from '../lib/pitch.js';
import { colOf } from './colors.js';
import { boxOf, lane } from './lane-box.js';
import { canvas } from './graph.js';

const WHITE = [0, 2, 4, 5, 7, 9, 11];
const FRONT = 12 / 7; // a white key's width at the front, in semitones
const BLACK_LEN = 0.6; // how far the black keys reach
const isBlack = (m) => BLACK.includes(((m % 12) + 12) % 12);
// the left edge of a white key's front, counted in semitones (C of an octave starts at 12 × octave, as its row does)
const frontOf = (m) => 12 * Math.floor(m / 12) + WHITE.indexOf(((m % 12) + 12) % 12) * FRONT;

// a shape with round corners (older phones: plain corners)
function shape(g, x, y, w, h, r) {
  g.beginPath();
  if (g.roundRect) g.roundRect(x, y, w, h, r);
  else g.rect(x, y, w, h);
  g.fill();
}
// the key under a finger: x = how far above the bottom edge, y = from the right edge (evOn in lane-box.js)
export function fallKeyAt(x, y) {
  const { lo, hi } = S.view,
    rh = (boxOf(canvas).height - 8) / (hi - lo + 1),
    p = hi + 1 - (y - 4) / rh, // 60.0 to 61.0 = the row of middle C
    row = Math.floor(p),
    inside = (m) => Math.max(lo, Math.min(hi, m));
  if (isBlack(row) && x > lane.label * (1 - BLACK_LEN)) return inside(row);
  const oct = 12 * Math.floor(p / 12);
  return inside(oct + WHITE[Math.min(6, Math.floor((p - oct) / FRONT))]);
}

// v: what draw() worked out; lit: Map note → colour; dot: your voice { m, color } or null. Drawn upright, in screen directions
export function drawFallKeys(g, v, lit, dot) {
  const { lo, hi, rh, dpr } = v,
    W = v.h,
    top = v.w - lane.label,
    H = lane.label,
    X = (p) => W - 4 - (hi + 1 - p) * rh; // semitones → place from the left
  g.save();
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.fillStyle = '#8f999f';
  g.fillRect(0, top, W, H);
  g.textAlign = 'center';
  g.textBaseline = 'alphabetic';
  // one octave more on each side: their fronts reach into the picture
  for (let m = lo - 2; m <= hi + 2; m++) {
    if (isBlack(m)) continue;
    const x = X(frontOf(m)),
      w = FRONT * rh;
    g.fillStyle = '#e4e9ec';
    shape(g, x + 0.5, top, w - 1, H - 1, [0, 0, 4, 4]);
    const color = m >= lo && m <= hi && lit.get(m);
    if (color) {
      g.globalAlpha = 0.6;
      g.fillStyle = color;
      g.fill();
      g.globalAlpha = 1;
    }
    const isC = m % 12 === 0;
    if (m < lo || m > hi || (!isC && w < 22)) continue;
    g.fillStyle = isC || color ? '#13212b' : '#55636d';
    g.font = (isC || color ? '600 ' : '400 ') + '12px ' + colOf('--font-mono');
    g.fillText(isC && w >= 18 ? noteName(m) : noteName(m).replace(/\d+$/, ''), x + w / 2, top + H - 8);
  }
  for (let m = lo; m <= hi; m++) {
    if (!isBlack(m)) continue;
    g.fillStyle = '#26292c';
    shape(g, X(m) + 1, top, rh - 2, H * BLACK_LEN, [0, 0, 3, 3]);
    if (!lit.get(m)) continue;
    g.globalAlpha = 0.85;
    g.fillStyle = lit.get(m);
    g.fill();
    g.globalAlpha = 1;
  }
  g.fillStyle = colOf('--warm'); // the playhead: here a note is sung
  g.fillRect(0, top - 2, W, 2);
  if (dot && dot.m > lo - 0.5 && dot.m < hi + 0.5) {
    g.fillStyle = dot.color;
    g.strokeStyle = colOf('--lane-bg');
    g.lineWidth = 2;
    g.beginPath();
    g.arc(X(dot.m + 0.5), top - 1, 7, 0, Math.PI * 2);
    g.fill();
    g.stroke();
  }
  // the finger hides its key: the name stands large above it
  if (S.kbTip && S.kbNote != null) {
    const name = noteName(S.kbNote);
    g.font = '600 26px ' + colOf('--font-mono');
    const w = g.measureText(name).width + 28,
      x = Math.max(6, Math.min(W - w - 6, X(S.kbNote + 0.5) - w / 2));
    g.fillStyle = colOf('--accent');
    shape(g, x, top - 64, w, 44, 12);
    g.fillStyle = colOf('--accent-ink');
    g.textBaseline = 'middle';
    g.fillText(name, x + w / 2, top - 41);
  }
  g.restore();
}
