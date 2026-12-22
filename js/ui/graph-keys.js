// The keys left of the pitch graph, the notes that are lit on them, and the dot of your voice at the playhead.
import { S } from '../state.js';
import { BLACK, noteName } from '../lib/pitch.js';
import { LABELW } from '../beat.js';
import { songTime } from '../time.js';
import { targetAt, ANA_LAG, FB, grade, busyAt, tgNear, centsDiff } from '../target.js';
import { colOf } from './colors.js';
import { lane } from './lane-box.js';
import { drawFallKeys } from './fall-keys.js';

// v: what draw() in graph.js worked out (size, rows, times)
function keyLabel(c, v, m, on) {
  const { rh, yOf } = v;
  const pc = ((m % 12) + 12) % 12,
    bk = BLACK.includes(pc);
  if (!(on || rh >= 13 || (!bk && rh >= 8) || pc === 0)) return;
  c.textAlign = 'right';
  c.textBaseline = 'middle';
  c.font = (pc === 0 || on ? '600 ' : '400 ') + Math.min(11, Math.max(9, rh - 3)) + 'px ' + colOf('--font-mono');
  c.fillStyle =
    on && !bk
      ? colOf('--key-hit-ink')
      : bk
        ? colOf('--key-black-ink')
        : pc === 0
          ? colOf('--key-c-ink')
          : colOf('--key-ink');
  c.fillText(noteName(m), LABELW - 6, yOf(m) + 0.5);
}
// white keys, dark black keys, a line between neighbouring white keys: drawn once (with the note names) and reused until
// the view or the colours change
function drawKeyboard(g, v) {
  const { lo, hi, h, dpr, rh, yOf } = v;

  const kk = [lo, hi, h, dpr, S.stripTok || 0].join('|');
  if (!S.kbImg || S.kbImg.key !== kk) {
    const cv = document.createElement('canvas');
    cv.width = Math.ceil(LABELW * dpr);
    cv.height = Math.round(h * dpr);
    const c = cv.getContext('2d');
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.fillStyle = colOf('--key-white');
    c.fillRect(0, 0, LABELW, h);
    for (let m = lo; m <= hi; m++) {
      const pc = ((m % 12) + 12) % 12,
        y = yOf(m);
      if (BLACK.includes(pc)) {
        c.fillStyle = colOf('--key-black');
        c.fillRect(0, y - rh / 2 + 0.5, LABELW - 1, rh - 1);
      } else if (pc === 0 || pc === 5) {
        c.fillStyle = colOf('--lane-c');
        c.fillRect(0, Math.round(y + rh / 2) - 0.5, LABELW, 1);
      }
    }
    c.fillStyle = colOf('--line');
    c.fillRect(LABELW - 1, 0, 1, h);
    for (let m = lo; m <= hi; m++) keyLabel(c, v, m, false);
    S.kbImg = { cv, key: kk };
  }
  g.drawImage(S.kbImg.cv, 0, 0, LABELW, h);
}
// The finger hides the key it presses, so the note's name also stands above it, clear of the keys (3.2.44).
// At the top edge there is no room above; it is far enough to the right to be seen there too.
const TIP = { x: LABELW + 28, h: 44, up: 78, edge: 8, pad: 14 };
function drawKeyTip(g, v) {
  if (!S.kbTip || S.kbNote == null) return;
  const name = noteName(S.kbNote),
    top = Math.max(TIP.edge, v.yOf(S.kbNote) - TIP.up);
  g.font = '600 26px ' + colOf('--font-mono');
  g.textAlign = 'left';
  g.textBaseline = 'middle';
  g.fillStyle = colOf('--accent');
  g.beginPath();
  const w = g.measureText(name).width + 2 * TIP.pad;
  if (g.roundRect) g.roundRect(TIP.x, top, w, TIP.h, 12);
  else g.rect(TIP.x, top, w, TIP.h);
  g.fill();
  g.fillStyle = colOf('--accent-ink');
  g.fillText(name, TIP.x + TIP.pad, top + TIP.h / 2 + 1);
}
export function drawKeys(g, v) {
  const { lo, hi, h, rh, yOf, now, headX, xOf } = v;
  const tgNow = targetAt(now),
    hit = isNaN(tgNow) ? null : Math.round(tgNow);
  if (!lane.falls) drawKeyboard(g, v);
  const lit = []; // rows painted over below get their note name drawn again on top
  if (!lane.falls && S.kbNote != null && S.kbNote >= lo && S.kbNote <= hi) {
    const y = yOf(S.kbNote);
    g.fillStyle = colOf('--accent');
    g.globalAlpha = 0.55;
    g.fillRect(0, y - rh / 2 + 0.5, LABELW - 1, rh - 1);
    g.globalAlpha = 1;
    lit.push(S.kbNote);
  }
  {
    const ab = document.getElementById('kbAuto');
    if (ab && ab.hidden === !!S.viewManual) ab.hidden = !S.viewManual;
  }
  const dotM = S.playing ? (S.playYou && !S.review ? S.playYou.m : NaN) : S.live;
  // while singing, the dot sits where the voice belongs in the song: the app hears you later than you sing (Voice delay),
  // so it is drawn that much behind the playhead, on the target you were singing against, and coloured the way the score counts it
  const dotT = S.playing ? songTime() - (S.delay + ANA_LAG) * S.rate : now,
    dotX = S.playing ? Math.max(LABELW + 8, Math.min(headX, xOf(dotT))) : headX;
  let voice = null;
  if (!isNaN(dotM)) {
    const lm = Math.round(dotM),
      tgL = S.playing ? tgNear(dotT, dotM) : targetAt(now),
      gc = isNaN(tgL)
        ? colOf('--you-idle')
        : colOf('--' + grade(centsDiff(dotM, tgL), S.playing && busyAt(dotT) ? FB().busy : 1));
    if (lane.falls) voice = { m: dotM, color: gc };
    else if (lm >= lo && lm <= hi) {
      const y = yOf(lm);
      g.fillStyle = gc;
      g.globalAlpha = 0.5;
      g.fillRect(0, y - rh / 2 + 0.5, LABELW - 1, rh - 1);
      g.globalAlpha = 1;
      lit.push(lm);
    }
    const yy = yOf(dotM);
    if (!lane.falls && yy > 0 && yy < h) {
      g.fillStyle = gc;
      g.beginPath();
      g.arc(dotX, yy, 7, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = colOf('--lane-bg');
      g.lineWidth = 2;
      g.stroke();
    }
  }
  if (lane.falls) {
    const on = new Map(); // the last one wins: the key you press, over your voice, over the target
    if (hit != null) on.set(hit, { color: colOf('--key-hit'), alpha: 1, target: true });
    if (voice) on.set(Math.round(voice.m), { color: voice.color, alpha: 0.5, target: Math.round(voice.m) === hit });
    if (S.kbNote != null) on.set(S.kbNote, { color: colOf('--accent'), alpha: 0.55 });
    drawFallKeys(g, v, on, voice);
    return;
  }
  if (hit != null && hit >= lo && hit <= hi) {
    const y = yOf(hit);
    g.fillStyle = colOf('--key-hit');
    g.fillRect(0, y - rh / 2 + 0.5, LABELW - 1, rh - 1);
    g.fillStyle = colOf('--accent');
    g.fillRect(0, y - rh / 2 + 0.5, 3, rh - 1);
    lit.push(hit);
  }
  [...new Set(lit)].forEach((m) => {
    if (m === hit) return;
    keyLabel(g, v, m, false);
  });
  if (hit != null && hit >= lo && hit <= hi) keyLabel(g, v, hit, true);
  drawKeyTip(g, v);
}
