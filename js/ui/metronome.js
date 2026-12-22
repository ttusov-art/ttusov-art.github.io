// The click: which beats it plays, scheduled a little ahead, and its button.
import { setStatus } from './messages.js';
import { pct } from '../lib/format.js';
import { loopActive } from './loop.js';
import { S, $ } from '../state.js';
import { applyGains } from '../sound.js';
import { barPos, beatsIn, curT, segAt } from '../beat.js';
import { paintSoundPop } from './sound-pop.js';
// ===== metronome: clicks on the beat grid, scheduled slightly ahead =====
// A simple toggle: off, or a click on every beat with beat 1 accented (3.1.16).
// The old 2·4 and beat-1-only modes are in git history before 3.1.16; a phone that had one saved now gets 'all'.
S.met = { on: false, mode: 'off', k: null, epoch: null, nodes: [] };
function metClick(at, strong) {
  const c = S.ctx,
    o = c.createOscillator(),
    g = c.createGain();
  o.type = 'square';
  o.frequency.value = strong ? 2200 : 1400;
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(strong ? 1 : 0.45, at + 0.002);
  g.gain.exponentialRampToValueAtTime(0.0001, at + 0.035);
  const f = c.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.value = o.frequency.value;
  f.Q.value = 2;
  o.connect(f).connect(g).connect(S.gMet);
  o.start(at);
  o.stop(at + 0.05);
  S.met.nodes.push(o);
  o.onended = () => {
    const i = S.met.nodes.indexOf(o);
    if (i >= 0) S.met.nodes.splice(i, 1);
  };
}
export function metCancel() {
  S.met.nodes.forEach((o) => {
    try {
      o.stop();
    } catch (e) {}
  });
  S.met.nodes = [];
  S.met.k = null;
  S.met.epoch = null;
}
export function metSchedule(now) {
  if (!S.met.on || !S.beat || !S.playing || S.review) return;
  if (S.met.epoch !== S.startAt) {
    metCancel();
    S.met.epoch = S.startAt;
  }
  const end = Math.min(now + 0.25 * S.rate, loopActive() ? S.loop.b - 0.01 : S.dur),
    from = S.met.k != null ? S.met.k : Math.max(now, S.pos0) - 1e-6; // S.met.k: time of the last scheduled beat
  let last = S.met.k;
  beatsIn(from, end, 1, (t, k, s) => {
    if (S.met.k != null && t <= S.met.k + 1e-4) return;
    last = t;
    const at = S.startAt + (t - S.pos0) / S.rate,
      pos = barPos(k, s);
    if (at >= S.ctx.currentTime) metClick(at, pos === 0);
  });
  S.met.k = last != null ? last : from;
}
function setMetMode(m) {
  S.met.mode = m === 'off' ? 'off' : 'all';
  S.met.on = S.met.mode === 'all';
  const b = $('#metBtn');
  b.setAttribute('aria-pressed', String(S.met.on));
  b.classList.toggle('guide-on', S.met.on);
  b.title = 'Click: ' + (S.met.on ? 'on' : 'off') + ' (tap for on/off and volume)';
  metCancel();
  paintSoundPop();
  try {
    localStorage.setItem('pc-met', S.met.mode);
  } catch (x) {}
}

// Click on or off, with a word in the status line (the switch in the sound pop-up, and the new-song wizard)
export function toggleMet() {
  const m = S.met.on ? 'off' : 'all';
  setMetMode(m);
  const bpm = S.beat ? Math.round(segAt(curT()).ref.bpm * S.rate) : 0,
    noBar =
      S.beat && S.beat.bar == null
        ? ' Mark the first beat of a bar with “Beat 1 here” in the editor so the accents fall right.'
        : '';
  setStatus(
    !S.beat && m !== 'off'
      ? 'Metronome on. It starts clicking once the beat grid for this song is found.'
      : m === 'off'
        ? 'Metronome off.'
        : 'Click on every beat, beat 1 accented (' + bpm + ' BPM).' + noBar,
  );
}

// called once at the start
export function initMetronome() {
  $('#volMet').addEventListener('input', (e) => {
    $('#volMetV').textContent = pct(+e.target.value);
    applyGains();
    try {
      localStorage.setItem('pc-volmet', e.target.value);
    } catch (x) {}
  });
  try {
    const v = localStorage.getItem('pc-volmet');
    if (v) {
      $('#volMet').value = v;
      $('#volMetV').textContent = Math.round(+v * 100) + '%';
    }
    {
      // '1' (very old), 'all', and the retired 'back' and 'one' all mean on
      const mv = localStorage.getItem('pc-met');
      if (mv && mv !== 'off') setMetMode('all');
    }
  } catch (x) {}
}
