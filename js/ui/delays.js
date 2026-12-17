// The two delay settings. Delay compensation: your voice reaches the app late (headphones + microphone), so it is moved back.
// Picture delay: the sound reaches your ears late (headphones), so the picture waits for it.
import { S, $ } from '../state.js';
import { ensureCtx } from '../sound.js';
import { setStatus } from './messages.js';
import { draw } from './graph.js';

const inSteps = (ms, max) => Math.max(0, Math.min(max, Math.round(ms / 10) * 10));
function remember(key, ms) {
  try {
    localStorage.setItem(key, String(ms));
  } catch (e) {}
}
function recall(key) {
  try {
    const v = localStorage.getItem(key);
    return v ? +v : null;
  } catch (e) {
    return null;
  }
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
  remember('pc-delay', ms);
  return ms;
}
export function setPictureDelay(ms, save = true) {
  ms = inSteps(ms, 600);
  S.pdelay = ms / 1000;
  $('#pdelay').value = String(ms);
  $('#pdelayV').textContent = ms + ' ms';
  $('#pdV').textContent = ms + ' ms';
  if (save) remember('pc-pdelay', ms);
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
  // the button in the result after a run ("Your note starts were late … Add 60 ms")
  $('#resultText').addEventListener('click', (e) => {
    const b = e.target.closest('.fix-delay');
    if (!b) return;
    const ms = setDelay(S.delay * 1000 + +b.dataset.ms);
    b.disabled = true;
    b.textContent = 'Delay compensation is now ' + ms + ' ms';
    setStatus('Delay compensation set to ' + ms + ' ms. Sing the passage again to check.');
  });
}
