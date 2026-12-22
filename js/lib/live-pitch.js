// The note in a short piece of sound from the microphone, right now (real-time YIN, on about 16 000 samples a second).
// No page access. Shared by Part Coach (js/mic.js) and Keys (keys/js/mic.js).
import { f2m } from './pitch.js';

// buf: the newest samples (about 2048), sr: samples per second, fmin and fmax: the lowest and highest note to look for (Hz),
// ref: the note expected or just sung (null = unknown), work: { x: null, cm: null }, kept between calls so nothing is allocated.
// Returns a MIDI number with decimals (57.12 = A3, 12 cents high), or NaN for silence or no clear note.
export function livePitch(buf, sr, fmin, fmax, ref, work) {
  const dec = Math.max(1, Math.round(sr / 16000)),
    fs = sr / dec,
    n = Math.floor(buf.length / dec);
  if (!work.x || work.x.length !== n) {
    work.x = new Float32Array(n);
  }
  let e = 0;
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let k = 0; k < dec; k++) s += buf[i * dec + k];
    const v = s / dec;
    work.x[i] = v;
    e += v * v;
  }
  const rms = Math.sqrt(e / n);
  if (rms < 0.004) return NaN;
  const tauMin = Math.floor(fs / fmax),
    tauMax = Math.ceil(fs / fmin),
    W = n - tauMax - 2;
  if (W < 64) return NaN;
  if (!work.cm || work.cm.length < tauMax + 2) work.cm = new Float32Array(tauMax + 2);
  const x = work.x,
    cm = work.cm;
  let run = 0;
  cm[0] = 1;
  for (let tau = 1; tau <= tauMax + 1; tau++) {
    let sum = 0;
    for (let j = 0; j < W; j++) {
      const d = x[j] - x[j + tau];
      sum += d * d;
    }
    run += sum;
    cm[tau] = run > 0 ? (sum * tau) / run : 1;
  }
  let best = -1;
  for (let tau = tauMin; tau <= tauMax; tau++) {
    if (cm[tau] < 0.15) {
      while (tau + 1 <= tauMax && cm[tau + 1] < cm[tau]) tau++;
      best = tau;
      break;
    }
  }
  if (best < 0) return NaN;
  // octave check: a low voice on a phone microphone often has a weak fundamental, so the detector can latch onto an overtone
  // (one or two octaves too high). The voice is just as periodic at 2, 3 or 4 times that period, so among those
  // the one nearest the expected note (the target, or the note just sung) is taken, only when it is a clear octave-sized move.
  if (ref != null && !isNaN(ref)) {
    let pick = best,
      pd = Math.abs(f2m(fs / best) - ref);
    for (let k = 2; k <= 4; k++) {
      const c0 = Math.round(best * k);
      if (c0 + 3 > tauMax) break;
      let m = c0;
      for (let d = -3; d <= 3; d++) {
        const q = c0 + d;
        if (cm[q] < cm[m]) m = q;
      }
      if (cm[m] < 0.3) {
        const dd = Math.abs(f2m(fs / m) - ref);
        if (dd < pd - 6) {
          pick = m;
          pd = dd;
        }
      }
    }
    best = pick;
  }
  let t = best;
  const a = cm[best - 1],
    b = cm[best],
    c = cm[best + 1],
    den = a - 2 * b + c;
  if (den > 0) t = best + (0.5 * (a - c)) / den;
  return f2m(fs / t);
}
