// The guide tone: plays the target notes while the song runs.
import { targetAt } from '../target.js';
import { S } from '../state.js';
import { voiceOff, voiceOn } from '../sound.js';
import { m2f } from '../lib/pitch.js';
export function startTone() {
  stopTone();
  const c = S.ctx;
  if (S.toneSound && S.toneSound !== 'tone') {
    S.tone = { piano: true, v: null, m: NaN };
    return;
  } // piano sounds: one struck note per target note
  const o = c.createOscillator();
  o.type = 'triangle';
  o.frequency.value = 220;
  const env = c.createGain();
  env.gain.value = 0;
  const lp = c.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 1800;
  o.connect(lp).connect(env).connect(S.gTone);
  o.start();
  S.tone = { o, env, m: NaN };
}
export function stopTone() {
  if (!S.tone) return;
  if (S.tone.piano) {
    voiceOff(S.tone.v);
    S.tone = null;
    return;
  }
  try {
    S.tone.o.stop();
  } catch (e) {} // was stopped already
  S.tone.o.disconnect();
  S.tone.env.disconnect();
  S.tone = null;
}
export function updateTone(now) {
  if (!S.tone) return;
  const c = S.ctx,
    tg = targetAt(now),
    T = S.tone;
  if (T.piano) {
    const m = isNaN(tg) ? NaN : Math.round(tg);
    if (m === T.m || (isNaN(m) && isNaN(T.m))) return;
    voiceOff(T.v, !isNaN(m));
    T.v = isNaN(m) ? null : voiceOn(m, S.toneSound, S.gTone, 1.3);
    T.m = m;
    return;
  }
  if (isNaN(tg)) {
    if (!isNaN(T.m)) {
      T.env.gain.setTargetAtTime(0, c.currentTime, 0.02);
      T.m = NaN;
    }
    return;
  }
  const m = Math.round(tg);
  if (m !== T.m) {
    T.o.frequency.setTargetAtTime(m2f(m), c.currentTime, isNaN(T.m) ? 0.001 : 0.015);
    if (isNaN(T.m)) T.env.gain.setTargetAtTime(1, c.currentTime, 0.01);
    T.m = m;
  }
}
