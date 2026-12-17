// Changing the speed of a recording without changing its pitch. No page access; sr is the sample rate to play at.
import { fft } from './fft.js';

// bring a buffer to the audio context's sample rate (library voices are stored at 24 kHz)
async function toRate(buf, sr) {
  if (!buf) return null;
  if (buf.sampleRate === sr) return buf;
  const oc = new OfflineAudioContext(buf.numberOfChannels, Math.max(1, Math.ceil(buf.duration * sr)), sr);
  const s = oc.createBufferSource();
  s.buffer = buf;
  s.connect(oc.destination);
  s.start();
  return await oc.startRendering();
}
// slowing down (or speeding up) without changing the pitch: WSOLA. The sound is cut into overlapping 46 ms pieces that are laid
// further apart; each piece is placed where it fits the sound before it best. In the best version voice and backing are stretched separately
// (each fits best on its own; a single voice stretches very cleanly), the fit is found coarsely and then to the exact sample
// (no phasey highs) and the pieces overlap 3/4 (smoother joins). The backing of a loop goes through the phase vocoder below.
// whole songs: the quick version (coarse fit, voice and backing together, half overlap)
export async function wsola(bufs, rate, sr, onProg) {
  bufs = await Promise.all(bufs.map((b) => toRate(b, sr)));
  const N = 2048,
    Hs = 1024,
    D = 8,
    tol = 512,
    Ha = Hs * rate,
    Nd = N / D,
    td = tol / D;
  const len = Math.max(...bufs.map((b) => (b ? b.length : 0)));
  const mono = bufs.map((b) => {
    if (!b) return null;
    if (b.numberOfChannels === 1) return b.getChannelData(0);
    const a = b.getChannelData(0),
      c = b.getChannelData(1),
      m = new Float32Array(b.length);
    for (let i = 0; i < m.length; i++) m[i] = 0.5 * (a[i] + c[i]);
    return m;
  });
  const ny = Math.ceil(len / D),
    y = new Float32Array(ny);
  for (const m of mono) {
    if (!m) continue;
    for (let i = 0; i < ny; i++) {
      let s = 0;
      const o = i * D;
      for (let k = 0; k < D; k++) {
        const v = m[o + k];
        if (v !== undefined) s += v;
      }
      y[i] += s / D;
    }
  }
  const outLen = Math.ceil(len / rate) + N,
    frames = Math.floor((outLen - N) / Hs) + 1;
  const win = new Float32Array(N);
  for (let i = 0; i < N; i++) win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N);
  const outs = mono.map((m) => (m ? new Float32Array(outLen) : null));
  let start = 0;
  for (let k = 0; k < frames; k++) {
    const o = k * Hs;
    for (let c = 0; c < mono.length; c++) {
      const m = mono[c];
      if (!m) continue;
      const out = outs[c];
      for (let j = 0; j < N; j++) {
        const idx = start + j;
        if (idx >= 0 && idx < m.length) out[o + j] += m[idx] * win[j];
      }
    }
    const nextNom = Math.round((k + 1) * Ha),
      base = Math.floor(nextNom / D),
      tp = Math.floor((start + Hs) / D);
    let best = 0;
    if (tp >= 0 && tp + Nd < ny && base - td >= 0 && base + td + Nd < ny) {
      let bc = -Infinity;
      for (let d = -td; d <= td; d++) {
        const cb = base + d;
        let s = 0,
          e = 1e-9;
        for (let j = 0; j < Nd; j++) {
          const v = y[cb + j];
          s += y[tp + j] * v;
          e += v * v;
        }
        const sc = s / Math.sqrt(e);
        if (sc > bc) {
          bc = sc;
          best = d;
        }
      }
    }
    start = (base + best) * D;
    if (k % 400 === 0) {
      onProg && onProg(k / frames);
      await new Promise((r) => setTimeout(r, 0));
    }
  }
  return outs.map((o) => {
    if (!o) return null;
    const b = new AudioBuffer({ numberOfChannels: 1, length: o.length, sampleRate: sr });
    b.copyToChannel(o, 0);
    return b;
  });
}
// short loops (up to 20 s): the best version, the phase vocoder (pvTrack) for voice and backing
export async function wsolaHQ(bufs, rate, sr, onProg) {
  bufs = await Promise.all(bufs.map((b) => toRate(b, sr)));
  const live = bufs.filter(Boolean).length || 1;
  let done = 0;
  const outs = [];
  for (let i = 0; i < bufs.length; i++) {
    const b = bufs[i];
    if (!b) {
      outs.push(null);
      continue;
    }
    // memory: the voice (one voice, in the middle) stays mono; the backing keeps its stereo while the slowed song is under 6 minutes
    const stereo = i > 0 && b.length / rate / sr < 360;
    const pr = (p) => onProg && onProg((done + p) / live),
      o = await pvTrack(b, rate, sr, pr, stereo);
    done++;
    outs.push(o);
  } // voice and backing both through the phase vocoder (the voice track holds several singers)
  return outs;
}
// ----- the best quality for short loops, step 2: the backing (chords, piano) with a phase vocoder -----
// Each 85 ms window is turned into its frequencies; the frequencies are laid further apart and their phases advanced so that
// every partial keeps sounding continuous. "Phase locking": the bins around each peak follow that peak, so a piano note keeps its
// colour instead of going hollow. At a sudden attack (a new chord, a drum) the phases are reset, so attacks stay crisp.
// Stereo: the phase changes are worked out on left+right together and applied to both, so the stereo image stays put.
async function pvTrack(buf, rate, sr, onProg, stereo) {
  const N = sr > 32000 ? 4096 : 2048,
    Hs = N / 4,
    B = N / 2 + 1,
    nch = stereo ? Math.min(2, buf.numberOfChannels) : 1,
    len = buf.length;
  const ch = [];
  for (let c = 0; c < nch; c++) ch.push(buf.getChannelData(c));
  if (nch === 1 && buf.numberOfChannels > 1) {
    const a = buf.getChannelData(0),
      b = buf.getChannelData(1),
      x = new Float32Array(len);
    for (let i = 0; i < len; i++) x[i] = 0.5 * (a[i] + b[i]);
    ch[0] = x;
  }
  const win = new Float32Array(N);
  for (let i = 0; i < N; i++) win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N);
  const outLen = Math.ceil(len / rate) + N,
    frames = Math.floor((outLen - N) / Hs) + 1,
    out = ch.map(() => new Float32Array(outLen)),
    wsum = new Float32Array(outLen);
  const re = ch.map(() => new Float64Array(N)),
    im = ch.map(() => new Float64Array(N)),
    mag = new Float64Array(B),
    ph = new Float64Array(B),
    prevPh = new Float64Array(B),
    psi = new Float64Array(B),
    cph = ch.map(() => new Float64Array(B));
  const omega = new Float64Array(B);
  for (let k = 0; k < B; k++) omega[k] = (2 * Math.PI * k) / N;
  const princ = (x) => x - 2 * Math.PI * Math.round(x / (2 * Math.PI));
  let prevA = -1,
    prevE = 0,
    first = true;
  const peak = new Int32Array(B);
  for (let f = 0; f < frames; f++) {
    const ta = Math.round(f * Hs * rate);
    for (let c = 0; c < nch; c++) {
      const x = ch[c],
        r = re[c],
        m = im[c];
      for (let j = 0; j < N; j++) {
        const i = ta + j;
        r[j] = i < len ? x[i] * win[j] : 0;
        m[j] = 0;
      }
      fft(r, m);
    }
    let E = 0;
    for (let k = 0; k < B; k++) {
      let sr2 = 0,
        si = 0;
      for (let c = 0; c < nch; c++) {
        sr2 += re[c][k];
        si += im[c][k];
        cph[c][k] = Math.atan2(im[c][k], re[c][k]);
      }
      mag[k] = Math.hypot(sr2, si);
      ph[k] = Math.atan2(si, sr2);
      E += mag[k] * mag[k];
    }
    const attack = first || (E > prevE * 2.5 && E > 1e-6); // a sudden jump in energy: an attack
    if (attack) {
      for (let k = 0; k < B; k++) psi[k] = ph[k];
    } else {
      const dA = ta - prevA;
      let np = 0;
      for (let k = 0; k < B; k++) {
        const m0 = mag[k];
        if ((k < 2 || (m0 > mag[k - 1] && m0 >= mag[k - 2])) && (k > B - 3 || (m0 > mag[k + 1] && m0 >= mag[k + 2])))
          peak[np++] = k;
      }
      if (!np) {
        for (let k = 0; k < B; k++) psi[k] += omega[k] * Hs;
      } else {
        let pi = 0;
        const newPsi = new Float64Array(B);
        for (let q = 0; q < np; q++) {
          const k = peak[q],
            w = omega[k] + (dA > 0 ? princ(ph[k] - prevPh[k] - omega[k] * dA) / dA : 0);
          newPsi[k] = psi[k] + w * Hs;
        }
        for (let k = 0; k < B; k++) {
          while (pi < np - 1 && Math.abs(peak[pi + 1] - k) < Math.abs(peak[pi] - k)) pi++;
          const p = peak[pi];
          if (k !== p) newPsi[k] = newPsi[p] + (ph[k] - ph[p]);
        } // the bins around a peak follow it
        psi.set(newPsi);
      }
    }
    for (let k = 0; k < B; k++) prevPh[k] = ph[k];
    prevA = ta;
    prevE = E;
    first = false;
    const o = f * Hs;
    for (let c = 0; c < nch; c++) {
      const r = re[c],
        m = im[c],
        cp = cph[c];
      for (let k = 0; k < B; k++) {
        const a = Math.hypot(r[k], m[k]),
          p = cp[k] + (psi[k] - ph[k]);
        r[k] = a * Math.cos(p);
        m[k] = a * Math.sin(p);
        if (k > 0 && k < N / 2) {
          r[N - k] = r[k];
          m[N - k] = -m[k];
        }
      }
      m[0] = 0;
      m[N / 2] = 0;
      fft(r, m, true);
      const y = out[c];
      for (let j = 0; j < N; j++) y[o + j] += r[j] * win[j];
    }
    for (let j = 0; j < N; j++) wsum[o + j] += win[j] * win[j];
    if (f % 60 === 0) {
      onProg && onProg(f / frames);
      await new Promise((r) => setTimeout(r, 0));
    }
  }
  for (let i = 0; i < outLen; i++) {
    const w = wsum[i];
    if (w > 1e-3) {
      const g = 1 / w;
      for (let c = 0; c < nch; c++) out[c][i] *= g;
    }
  }
  const ob = new AudioBuffer({ numberOfChannels: nch, length: outLen, sampleRate: sr });
  out.forEach((x, c) => ob.copyToChannel(x, c));
  return ob;
}
