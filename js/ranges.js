// Voice ranges: where the pitch tracker looks for notes (file analysis and live microphone), and finding the pitch line
// in a recording. No page access; each part's chosen range is kept on the device ('pc-partrange').
import { S } from './state.js';
import { RANGES } from './lib/ranges.js';
import { yinTrack, contourOf } from './lib/pitch.js';

// the range each part has chosen on this device ({ 'Tenor 2': 'high' }); a broken list counts as empty
export function partRanges() {
  try {
    return JSON.parse(localStorage.getItem('pc-partrange') || '{}') || {};
  } catch (e) {
    return {};
  }
}

// without a choice: high voices by their name, everyone else low
export function defaultRange(part) {
  return /sopran|alt|mezzo|high|treble/i.test(part || '') ? 'high' : 'low';
}

// 'low' or 'high' for a part (the chosen part when none is given)
export function rangeKey(part) {
  part = part || S.part;
  const r = partRanges()[part];
  return RANGES[r] ? r : defaultRange(part);
}

// the range of the open song's part
export function curRange() {
  return RANGES[rangeKey(S.curPart || S.part)];
}

// the pitch line of a recording: filtered to the voice range, then tracked (rk: 'low' or 'high', else the open part's)
export async function pitchLineOf(buf, onProg, rk) {
  const R0 = RANGES[rk] || curRange(),
    SR = R0.sr;
  const len = Math.ceil(buf.duration * SR),
    oc = new OfflineAudioContext(1, len, SR);
  const src = oc.createBufferSource();
  src.buffer = buf;
  const hp = oc.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = 70;
  const lp = oc.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = R0.lp;
  src.connect(hp).connect(lp).connect(oc.destination);
  src.start();
  const x = (await oc.startRendering()).getChannelData(0);
  const tr = await yinTrack(x, SR, R0.fmin, R0.fmax, onProg);
  const mm = contourOf(tr),
    tt = new Float32Array(tr.n);
  for (let i = 0; i < tr.n; i++) tt[i] = i * tr.hop + tr.t0;
  return { tt, mm, hop: tr.hop, t0: tr.t0 };
}
