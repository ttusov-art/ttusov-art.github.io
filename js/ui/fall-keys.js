// The piano under the falling notes (a phone held sideways, 3.10.0). At the back every key is as wide as its row of the graph,
// so a note lands exactly on its key; at the front the white keys are equally wide, as on a real piano.
import { S } from '../state.js';
import { BLACK, noteName, widenRange } from '../lib/pitch.js';
import { colOf } from './colors.js';
import { boxOf, lane } from './lane-box.js';
import { canvas } from './graph.js';

const WHITE = [0, 2, 4, 5, 7, 9, 11];
const FRONT = 12 / 7; // a white key's width at the front, in semitones
const BLACK_LEN = 0.56; // how far the black keys reach
const ROW = 13; // the widest a semitone gets by itself: white keys of about 22 px, just wide enough for their names (3.12.5)
const isBlack = (m) => BLACK.includes(((m % 12) + 12) % 12);
// the left edge of a white key's front, counted in semitones (C of an octave starts at 12 × octave, as its row does)
const frontOf = (m) => 12 * Math.floor(m / 12) + WHITE.indexOf(((m % 12) + 12) % 12) * FRONT;

// the automatic range of a song: sideways, a song with few notes gets more keys around them, not wider keys
export function fallRange(lo, hi) {
  if (!lane.falls) return { lo, hi };
  return widenRange(lo, hi, Math.min(61, Math.floor((boxOf(canvas).height - 8) / ROW))); // 61: as many as two fingers can show
}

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

// v: what draw() worked out; lit: Map note → { color, alpha, target }; dot: your voice { m, color } or null. Drawn upright, in screen directions
export function drawFallKeys(g, v, lit, dot) {
  const { lo, hi, rh, dpr } = v,
    W = v.h,
    top = v.w - lane.label,
    H = lane.label,
    X = (p) => W - 4 - (hi + 1 - p) * rh; // semitones → place from the left
  g.save();
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  // the colours and note names of the upright keys (graph-keys.js): the same keys, only lying down
  const paint = (m, x, w, h) => {
    const l = lit.get(m);
    if (!l) return;
    g.globalAlpha = l.alpha;
    g.fillStyle = l.color;
    g.fillRect(x, top, w, h);
    g.globalAlpha = 1;
    if (!l.target) return;
    g.fillStyle = colOf('--accent'); // the target has a teal edge at the outer end, as upright
    g.fillRect(x, top + h - 3, w, 3);
  };
  const name = (m, x, y, room) => {
    const isC = m % 12 === 0,
      black = isBlack(m),
      target = lit.get(m) && lit.get(m).target,
      strong = isC || target;
    if (room < 20 && !isC) return;
    g.fillStyle = colOf(black ? '--key-black-ink' : target ? '--key-hit-ink' : isC ? '--key-c-ink' : '--key-ink');
    g.font = (strong ? '600 ' : '400 ') + '12px ' + colOf('--font-mono');
    g.fillText(noteName(m), x, y);
  };
  g.fillStyle = colOf('--key-white');
  g.fillRect(0, top, W, H);
  g.textAlign = 'center';
  g.textBaseline = 'alphabetic';
  // a little more on each side: those fronts reach into the picture
  for (let m = lo - 2; m <= hi + 2; m++) {
    if (isBlack(m)) continue;
    const x = X(frontOf(m)),
      w = FRONT * rh;
    if (m >= lo && m <= hi) paint(m, x, w, H);
    g.fillStyle = colOf('--lane-c');
    g.fillRect(Math.round(x) - 0.5, top, 1, H);
    if (m >= lo && m <= hi) name(m, x + w / 2, top + H - 6, w);
  }
  for (let m = lo; m <= hi; m++) {
    if (!isBlack(m)) continue;
    const x = X(m) + 0.5,
      h = Math.round(H * BLACK_LEN);
    g.fillStyle = colOf('--key-black');
    g.fillRect(x, top, rh - 1, h);
    paint(m, x, rh - 1, h);
    name(m, x + rh / 2 - 0.5, top + h - 7, rh - 6);
  }
  if (lane.head === 0) {
    g.fillStyle = colOf('--warm'); // the playhead: here a note is sung (in the Editor it stands higher, draw() paints it)
    g.fillRect(0, top - 2, W, 2);
  }
  if (dot && dot.m > lo - 0.5 && dot.m < hi + 0.5) {
    g.fillStyle = dot.color;
    g.strokeStyle = colOf('--lane-bg');
    g.lineWidth = 2;
    g.beginPath();
    // on the keys, half way down the black ones (3.12.6): there every key is as wide as its row, so the dot is on the right one
    g.arc(X(dot.m + 0.5), top + (H * BLACK_LEN) / 2, 7, 0, Math.PI * 2);
    g.fill();
    g.stroke();
  }
  // the finger hides its key: the name stands large above it
  if (S.kbTip && S.kbNote != null) {
    const label = noteName(S.kbNote);
    g.font = '600 26px ' + colOf('--font-mono');
    const w = g.measureText(label).width + 28,
      x = Math.max(6, Math.min(W - w - 6, X(S.kbNote + 0.5) - w / 2));
    g.fillStyle = colOf('--accent');
    shape(g, x, top - 64, w, 44, 12);
    g.fillStyle = colOf('--accent-ink');
    g.textBaseline = 'middle';
    g.fillText(label, x + w / 2, top - 41);
  }
  g.restore();
}
