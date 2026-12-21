// The two delay settings. Delay compensation: your voice reaches the app late (headphones + microphone), so it is moved back.
// Picture delay: the sound reaches your ears late (headphones), so the picture waits for it.
import { S, $ } from '../state.js';
import { readText, save } from '../prefs.js';
import { ensureCtx } from '../sound.js';
import { setStatus } from './messages.js';
import { draw } from './graph.js';
import { followDelay } from './takes.js';

const inSteps = (ms, max) => Math.max(0, Math.min(max, Math.round(ms / 10) * 10));
// a stored delay in ms, or null when none was saved
function recall(key) {
  const v = readText(key);
  return v ? +v : null;
}
function showDelay(ms) {
  S.delay = ms / 1000;
  $('#delay').value = String(ms);
  $('#delayV').textContent = ms + ' ms';
  paintHint();
}
export function setDelay(ms) {
  ms = Math.max(0, Math.min(ms, 1500)); // like the slider in Settings
  showDelay(ms);
  save('pc-delay', String(ms), 'the delay compensation');
  followDelay(); // your recordings move with it (3.2.32)
  return ms;
}
export function setPictureDelay(ms, keep = true) {
  ms = inSteps(ms, 600);
  S.pdelay = ms / 1000;
  $('#pdelay').value = String(ms);
  $('#pdelayV').textContent = ms + ' ms';
  $('#pdV').textContent = ms + ' ms';
  if (keep) save('pc-pdelay', String(ms), 'the picture delay');
  paintHint();
  draw();
}
function paintHint() {
  const d = Math.round((S.delay || 0) * 1000),
    p = Math.round((S.pdelay || 0) * 1000);
  $('#delayHint').hidden = !(p >= 100 && d < p - 30);
  $('#delayHint').textContent =
    'This is lower than your Picture delay (' +
    p +
    ' ms). With headphones it is usually a bit higher than the Picture delay, so it is probably too low.';
}
// the first time: what the browser says about the headphones
function guessPictureDelay() {
  try {
    ensureCtx();
    const ms = ((S.ctx.outputLatency || 0) + (S.ctx.baseLatency || 0)) * 1000;
    return ms > 20 ? ms : 0;
  } catch (e) {
    return 0;
  }
}
// called once at the start
export function initDelays() {
  const d = recall('pc-delay'),
    p = recall('pc-pdelay');
  if (d != null) showDelay(d);
  setPictureDelay(p == null ? guessPictureDelay() : p, false);
  $('#delay').addEventListener('input', (e) => setDelay(+e.target.value));
  $('#pdelay').addEventListener('input', (e) => setPictureDelay(+e.target.value));
  $('#pdDown').addEventListener('click', () => setPictureDelay(S.pdelay * 1000 - 20));
  $('#pdUp').addEventListener('click', () => setPictureDelay(S.pdelay * 1000 + 20));
  // the button in a check-up's numbers or under an open take ("Your note starts were late … Add 60 ms")
  document.addEventListener('click', (e) => {
    const b = e.target.closest('.fix-delay');
    if (!b) return;
    const ms = setDelay(S.delay * 1000 + +b.dataset.ms);
    b.disabled = true;
    b.textContent = 'Delay compensation is now ' + ms + ' ms';
    setStatus('Delay compensation set to ' + ms + ' ms. Sing the passage again to check.');
  });
}
