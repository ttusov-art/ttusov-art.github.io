// The target line: which note belongs where, and how close your voice is to it. No page access.
import { S } from './state.js';

export function targetAt(t) {
  const T = S.tT;
  if (!T || !T.length) return NaN;
  let a = 0,
    b = T.length - 1;
  if (t < T[0] - 0.03 || t > T[b] + 0.03) return NaN;
  while (b - a > 1) {
    const m = (a + b) >> 1;
    if (T[m] <= t) a = m;
    else b = m;
  }
  const i = Math.abs(T[a] - t) <= Math.abs(T[b] - t) ? a : b;
  return Math.abs(T[i] - t) < 0.03 ? S.tM[i] : NaN;
}
export function idxAt(t) {
  const T = S.tT;
  let lo = 0,
    hi = T.length - 1;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (T[m] < t) lo = m;
    else hi = m;
  }
  return Math.abs(T[lo] - t) <= Math.abs(T[hi] - t) ? lo : hi;
}
// the first note start at or after t
export function lowerOnset(t) {
  let a = 0,
    b = S.onsets.length;
  while (a < b) {
    const c = (a + b) >> 1;
    if (S.onsets[c].t < t) a = c + 1;
    else b = c;
  }
  return a;
}
export const ANA_LAG = 0.05; // the live pitch reading describes the voice about 50 ms ago
// how strict the feedback is (Settings → Feedback): pitch window in cents, timing window in seconds, how far the target may be shifted in time to meet you, and what counts as a solid phrase
export const FBL = {
  gentle: { good: 75, near: 150, tg: 0.15, tn: 0.3, win: 0.15, busy: 1.7, solid: 0.6 },
  normal: { good: 50, near: 100, tg: 0.08, tn: 0.2, win: 0.08, busy: 1.5, solid: 0.75 },
  strict: { good: 35, near: 70, tg: 0.06, tn: 0.15, win: 0.03, busy: 1.2, solid: 0.85 },
};
// Gentle unless this phone chose another level (3.2.38; Normal before)
S.fbLevel = (() => {
  try {
    const v = localStorage.getItem('pc-feedback');
    return FBL[v] ? v : 'gentle';
  } catch (e) {
    return 'gentle';
  }
})();
export function FB() {
  return FBL[S.fbLevel] || FBL.gentle;
}
export function grade(d, wide) {
  const a = Math.abs(d) / (wide || 1),
    f = FB();
  return a <= f.good ? 'good' : a <= f.near ? 'near' : 'off';
}
// fast, wordy passages: short notes, where the smoothed target line is least exact; judged more loosely
export function busyAt(t) {
  const O = S.onsets;
  if (!O || O.length < 2) return false;
  const k = lowerOnset(t + 0.001) - 1;
  if (k < 0 || k + 1 >= O.length) return false;
  return O[k + 1].t - O[k].t < 0.25;
}
// the target near t that is closest to what you sing (a little early or late is not a wrong note)
export function tgNear(t, you) {
  const w = FB().win;
  let best = targetAt(t);
  if (!w || isNaN(you)) return best;
  for (const dt of [-w, -w / 2, w / 2, w]) {
    const v = targetAt(t + dt);
    if (!isNaN(v) && (isNaN(best) || Math.abs(centsDiff(you, v)) < Math.abs(centsDiff(you, best)))) best = v;
  }
  return best;
}
export function centsDiff(you, target) {
  let d = (you - target) * 100;
  if (S.ignoreOct) {
    d = (((d % 1200) + 1800) % 1200) - 600;
  }
  return d;
}
