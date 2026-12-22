// Finding the sung notes in a recording (YIN pitch tracker), and note names. No page access.
// Notes are MIDI numbers: 60 is C4, 69 is A4 (440 Hz); one semitone is 1.

export const NAMES = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
export const BLACK = [1, 3, 6, 8, 10];
export const noteName = (m) => NAMES[((m % 12) + 12) % 12] + (Math.floor(m / 12) - 1);

export const f2m = (f) => 69 + 12 * Math.log2(f / 440);
export const m2f = (m) => 440 * Math.pow(2, (m - 69) / 12);
export async function yinTrack(x, sr, fmin, fmax, onProgress) {
  const W = Math.round(sr * 0.032),
    hop = Math.round(sr * 0.01);
  const tauMin = Math.max(2, Math.floor(sr / fmax)),
    tauMax = Math.ceil(sr / fmin);
  const n = Math.max(0, Math.floor((x.length - W - tauMax - 2) / hop));
  const f0 = new Float32Array(n),
    ap = new Float32Array(n),
    rms = new Float32Array(n),
    cm = new Float32Array(tauMax + 2);
  for (let i = 0; i < n; i++) {
    const s = i * hop;
    let e = 0;
    for (let j = 0; j < W; j++) {
      const v = x[s + j];
      e += v * v;
    }
    rms[i] = Math.sqrt(e / W);
    let run = 0;
    cm[0] = 1;
    for (let tau = 1; tau <= tauMax + 1; tau++) {
      let sum = 0;
      const o = s + tau;
      for (let j = 0; j < W; j++) {
        const df = x[s + j] - x[o + j];
        sum += df * df;
      }
      run += sum;
      cm[tau] = run > 0 ? (sum * tau) / run : 1;
    }
    let best = -1;
    for (let tau = tauMin; tau <= tauMax; tau++) {
      if (cm[tau] < 0.2) {
        while (tau + 1 <= tauMax && cm[tau + 1] < cm[tau]) tau++;
        best = tau;
        break;
      }
    }
    if (best < 0) {
      let mv = Infinity;
      for (let tau = tauMin; tau <= tauMax; tau++) {
        if (cm[tau] < mv) {
          mv = cm[tau];
          best = tau;
        }
      }
    }
    let t = best;
    if (best > 1 && best <= tauMax) {
      const a = cm[best - 1],
        b = cm[best],
        c = cm[best + 1],
        den = a - 2 * b + c;
      if (den > 0) t = best + (0.5 * (a - c)) / den;
    }
    f0[i] = sr / t;
    ap[i] = cm[best];
    if (onProgress && i % 300 === 0) {
      onProgress(i / n);
      await new Promise((r) => setTimeout(r, 0));
    }
  }
  const sorted = Array.from(rms).sort((a, b) => a - b);
  return {
    f0,
    ap,
    rms,
    n,
    hop: hop / sr,
    t0: W / 2 / sr,
    rmsRef: sorted.length ? sorted[Math.floor(sorted.length * 0.95)] : 1,
  };
}
export function median(a) {
  const s = a.slice().sort((x, y) => x - y),
    k = s.length >> 1;
  return s.length % 2 ? s[k] : (s[k - 1] + s[k]) / 2;
}
export function contourOf(tr) {
  const apT = 0.08 + (4 / 9) * 0.37,
    gate = tr.rmsRef * Math.pow(10, (-14 - (4 / 9) * 16) / 20);
  const raw = new Float32Array(tr.n),
    sm = new Float32Array(tr.n).fill(NaN);
  for (let i = 0; i < tr.n; i++) raw[i] = tr.ap[i] < apT && tr.rms[i] > gate ? f2m(tr.f0[i]) : NaN;
  for (let i = 0; i < tr.n; i++) {
    if (isNaN(raw[i])) continue;
    const w = [];
    for (let k = i - 3; k <= i + 3; k++) if (k >= 0 && k < tr.n && !isNaN(raw[k])) w.push(raw[k]);
    if (w.length >= 3) sm[i] = median(w);
  }
  return sm;
}

// a range of notes made wider, the same on both sides, until it has that many rows; it stays on the piano (A0 to C8)
export function widenRange(lo, hi, rows) {
  const more = Math.min(rows, 88) - (hi - lo + 1);
  if (more <= 0) return { lo, hi };
  const low = Math.max(21, Math.min(108 - (hi - lo) - more, lo - Math.floor(more / 2)));
  return { lo: low, hi: low + (hi - lo) + more };
}
