// Sound: the audio graph and its volumes, decoding, and single notes in three sounds (tone, simple piano, grand piano).
import { S, $ } from './state.js';
import { m2f } from './lib/pitch.js';
import { setStatus } from './ui/messages.js';

export function ensureCtx() {
  if (!S.ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    S.ctx = new AC({ latencyHint: 'interactive' });
    const c = S.ctx;
    S.limiter = c.createDynamicsCompressor();
    S.limiter.threshold.value = -8;
    S.limiter.knee.value = 6;
    S.limiter.ratio.value = 16;
    S.limiter.attack.value = 0.003;
    S.limiter.release.value = 0.2;
    S.master = c.createGain();
    S.master.gain.value = S.muteAll ? 0 : 1.3;
    S.limiter.connect(S.master).connect(c.destination);
    S.gGuide = c.createGain();
    S.gBack = c.createGain();
    S.gTone = c.createGain();
    S.gMet = c.createGain();
    S.gTake = c.createGain(); // your recorded voice in an open take (3.2.42)
    S.gGuide.connect(S.limiter);
    S.gBack.connect(S.limiter);
    S.gTone.connect(S.limiter);
    S.gMet.connect(S.limiter);
    S.gTake.connect(S.limiter);
    applyGains();
  }
  return S.ctx;
}
export function applyGains() {
  if (!S.gGuide) return;
  S.gGuide.gain.value = S.guideMuted ? 0 : +$('#volGuide').value * (S.normGuide || 1);
  S.gBack.gain.value = S.backMuted ? 0 : +$('#volBack').value * (S.normBack || 1);
  S.gTone.gain.value = S.toneMuted ? 0 : +$('#volTone').value * 0.35;
  if (S.gMet) S.gMet.gain.value = +$('#volMet').value * 0.9;
  if (S.gTake) S.gTake.gain.value = S.takeMuted ? 0 : +$('#volTake').value;
}
// loudness of the louder passages (90th percentile of 50 ms RMS)
function loudness(buf) {
  if (!buf) return 0;
  const x = buf.getChannelData(0),
    win = Math.round(buf.sampleRate * 0.05),
    vals = [];
  for (let s = 0; s + win <= x.length; s += win) {
    let e = 0;
    for (let j = 0; j < win; j += 2) {
      const v = x[s + j];
      e += v * v;
    }
    vals.push(Math.sqrt(e / (win / 2)));
  }
  if (!vals.length) return 0;
  vals.sort((a, b) => a - b);
  return vals[Math.floor(vals.length * 0.9)];
}
export function normalize() {
  const target = 0.15,
    lg = loudness(S.guideBuf),
    lb = loudness(S.backBuf);
  S.normGuide = lg > 1e-4 ? Math.min(10, Math.max(0.3, target / lg)) : 1;
  S.normBack = lb > 1e-4 ? Math.min(4, Math.max(0.3, target / lb)) : 1;
  applyGains();
}
export async function decode(buf) {
  const ctx = ensureCtx();
  return await new Promise((res, rej) => {
    const p = ctx.decodeAudioData(buf, res, rej);
    if (p && p.catch) p.catch(rej);
  });
}
// key volume follows the guide tone slider (at off, the keys still sound quietly)
export function keyVol() {
  const v = +$('#volTone').value;
  return (v > 0 ? v : 0.12) * 0.45;
}
// recorded grand piano: Salamander samples every minor third (C, D#, F#, A), pitched to the nearest note
const GRAND_URL = 'piano/', // Salamander Grand Piano samples (CC BY 3.0, Alexander Holm), kept next to the app
  GRAND_PC = { 0: 'C', 3: 'Ds', 6: 'Fs', 9: 'A' };
export const GRAND_NOTES = (() => {
  const a = [];
  for (let m = 21; m <= 108; m++) if (GRAND_PC[m % 12] !== undefined) a.push(m);
  return a;
})();
S.grand = {};
export function grandLoad(m) {
  if (S.grand[m]) return S.grand[m];
  const name = GRAND_PC[m % 12] + (Math.floor(m / 12) - 1) + '.mp3';
  // kept in the browser's cache storage after the first download, so the piano works offline and costs no data later
  const get = async () => {
    const url = GRAND_URL + name;
    let cache = null;
    try {
      cache = await caches.open('pc-grand-v1');
      const hit = await cache.match(url);
      if (hit) return hit.arrayBuffer();
    } catch (e) {} // no saved sounds here: downloaded instead
    const r = await fetch(url);
    if (!r.ok) throw new Error('HTTP ' + r.status);
    if (cache) {
      try {
        await cache.put(url, r.clone());
      } catch (e) {} // not kept: downloaded again next time
    }
    return r.arrayBuffer();
  };
  S.grand[m] = get()
    .then((b) => ensureCtx().decodeAudioData(b))
    .then(
      (buf) => {
        S.grand[m + 'g'] = grandGain(buf);
        return (S.grand[m + 'b'] = buf);
      },
      (e) => {
        delete S.grand[m];
        throw e;
      },
    );
  return S.grand[m];
}
// loudness of a recorded note: the loudest 50 ms in its first second, scaled so the strike is about as present as the guide voice
function grandGain(buf) {
  const x = buf.getChannelData(0),
    sr = buf.sampleRate,
    w = Math.round(sr * 0.05),
    end = Math.min(x.length, sr);
  let best = 1e-4;
  for (let i = 0; i + w <= end; i += Math.round(w / 2)) {
    let e = 0;
    for (let j = i; j < i + w; j++) e += x[j] * x[j];
    best = Math.max(best, Math.sqrt(e / w));
  }
  return Math.min(12, 0.2 / best);
}
function grandNearest(m) {
  let best = GRAND_NOTES[0];
  for (const n of GRAND_NOTES) if (Math.abs(n - m) < Math.abs(best - m)) best = n;
  return best;
}
export function grandPrefetch(quiet) {
  const lo = Math.max(21, Math.min(S.view.lo, 45) - 3),
    hi = Math.min(108, Math.max(S.view.hi, 72) + 3);
  let n = 0,
    ok = 0;
  const list = GRAND_NOTES.filter((m) => m >= lo && m <= hi);
  list.forEach((m) =>
    grandLoad(m)
      .then(
        () => {
          ok++;
        },
        () => {},
      )
      .finally(() => {
        if (++n === list.length && !quiet && (S.keySound === 'grand' || S.toneSound === 'grand'))
          setStatus(
            ok === list.length
              ? 'Grand piano ready.'
              : 'Some piano notes could not be downloaded; the simple piano fills in.',
            ok < list.length,
          );
      }),
  );
  return Promise.allSettled(list.map((m) => grandLoad(m)));
}
// one sounding note in the chosen sound ('tone', 'piano' or 'grand'), into dest at the given level
export function voiceOn(m, sound, dest, level, when) {
  const c = ensureCtx();
  if (c.state === 'suspended') c.resume();
  const t = Math.max(c.currentTime, when || 0),
    f = m2f(m),
    out = c.createGain();
  out.gain.value = level;
  out.connect(dest);
  const env = c.createGain();
  env.gain.setValueAtTime(0, t);
  env.connect(out);
  const oscs = [];
  let mul = 1;
  const gs = sound === 'grand' ? grandNearest(m) : null,
    gbuf = gs != null ? S.grand[gs + 'b'] : null;
  if (gs != null && !gbuf) grandLoad(gs).catch(() => {}); // not downloaded yet: the simple piano plays this time
  if (gbuf) {
    const src = c.createBufferSource();
    src.buffer = gbuf;
    src.playbackRate.value = Math.pow(2, (m - gs) / 12);
    src.connect(env);
    src.start(t);
    oscs.push(src);
    mul = (S.grand[gs + 'g'] || 2.2 * 0.45) / 0.45;
    out.gain.value = level * mul;
    env.gain.setValueAtTime(1, t);
  } else if (sound === 'piano' || sound === 'grand') {
    // a few partials with a quick attack and a natural fade, brighter at the start
    [
      [1, 1],
      [2, 0.45],
      [3, 0.22],
      [4, 0.12],
      [5, 0.06],
    ].forEach(([h, a]) => {
      const o = c.createOscillator(),
        g = c.createGain();
      o.type = 'sine';
      o.frequency.value = f * h * (1 + 0.0004 * h * h);
      g.gain.value = a;
      o.connect(g).connect(env);
      o.start(t);
      oscs.push(o);
    });
    env.gain.linearRampToValueAtTime(0.9, t + 0.006);
    env.gain.setTargetAtTime(0.35, t + 0.006, 0.25);
    env.gain.setTargetAtTime(0.0001, t + 1.2, 1.2);
  } else {
    const o = c.createOscillator();
    o.type = 'triangle';
    o.frequency.value = f;
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 1800;
    o.connect(lp).connect(env);
    o.start(t);
    oscs.push(o);
    env.gain.setTargetAtTime(0.8, t, 0.01);
  }
  return { env, out, oscs, m, mul };
}
export function voiceOff(v, quick, when) {
  if (!v) return;
  const t = Math.max(S.ctx.currentTime, when || 0);
  v.env.gain.cancelScheduledValues(t);
  v.env.gain.setValueAtTime(v.env.gain.value, t);
  v.env.gain.setTargetAtTime(0, t, quick ? 0.01 : 0.06);
  setTimeout(
    () => {
      v.oscs.forEach((o) => {
        try {
          o.stop();
        } catch (e) {} // was stopped already
        o.disconnect();
      });
      v.env.disconnect();
      v.out.disconnect();
    },
    (quick ? 100 : 500) + Math.max(0, (t - S.ctx.currentTime) * 1000),
  );
}
