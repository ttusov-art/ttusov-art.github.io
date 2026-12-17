// Finding the key of a song. No page access.
import { fft } from './fft.js';

// ===== musical key: chroma of the backing + notes of the pitch line, matched to major / minor key profiles (Krumhansl–Kessler) =====
const KK_MAJ = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88],
  KK_MIN = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];
export async function audioChroma(x, sr) {
  // 12 pitch classes, each frame weighted equally (loud parts don't dominate)
  const N = 4096,
    hop = 2048,
    re = new Float64Array(N),
    im = new Float64Array(N),
    win = new Float64Array(N),
    out = new Float64Array(12);
  for (let i = 0; i < N; i++) win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N);
  const k0 = Math.ceil((55 / sr) * N),
    k1 = Math.min(N / 2 - 1, Math.floor((2000 / sr) * N)),
    pcOf = new Int8Array(k1 + 1);
  for (let k = k0; k <= k1; k++) {
    const midi = 69 + 12 * Math.log2((k * sr) / N / 440);
    pcOf[k] = ((Math.round(midi) % 12) + 12) % 12;
  }
  const c = new Float64Array(12);
  for (let s = 0, f = 0; s + N <= x.length; s += hop, f++) {
    let e = 0;
    for (let i = 0; i < N; i++) {
      re[i] = x[s + i] * win[i];
      im[i] = 0;
      e += x[s + i] * x[s + i];
    }
    if (e < N * 1e-6) continue; // skip silence
    fft(re, im);
    c.fill(0);
    let tot = 0;
    for (let k = k0; k <= k1; k++) {
      const m = Math.hypot(re[k], im[k]);
      c[pcOf[k]] += m;
      tot += m;
    }
    if (tot > 0) for (let p = 0; p < 12; p++) out[p] += c[p] / tot;
    if (f % 200 === 0) await new Promise((r) => setTimeout(r, 0));
  }
  return out;
}
export function lineChroma(M) {
  const c = new Float64Array(12);
  if (M) for (const m of M) if (!isNaN(m)) c[((Math.round(m) % 12) + 12) % 12]++;
  return c;
}
export function keyScores(c) {
  // correlation with the 24 key profiles, best first
  const corr = (a, b) => {
    const ma = a.reduce((x, y) => x + y) / 12,
      mb = b.reduce((x, y) => x + y) / 12;
    let n = 0,
      da = 0,
      db = 0;
    for (let i = 0; i < 12; i++) {
      n += (a[i] - ma) * (b[i] - mb);
      da += (a[i] - ma) ** 2;
      db += (b[i] - mb) ** 2;
    }
    return da && db ? n / Math.sqrt(da * db) : 0;
  };
  const r = [];
  for (let t = 0; t < 12; t++)
    for (const [mode, P] of [
      ['major', KK_MAJ],
      ['minor', KK_MIN],
    ]) {
      const rot = P.map((_, i) => P[(((i - t) % 12) + 12) % 12]);
      r.push({ tonic: t, mode, r: corr(c, rot) });
    }
  return r.sort((a, b) => b.r - a.r);
}
export function combineChroma(back, line) {
  const nb = back ? back.reduce((x, y) => x + y) : 0,
    nl = line.reduce((x, y) => x + y);
  const c = new Float64Array(12);
  for (let i = 0; i < 12; i++) c[i] = (nb ? back[i] / nb : 0) + (nl ? ((nb ? 0.6 : 1) * line[i]) / nl : 0);
  return c;
}
