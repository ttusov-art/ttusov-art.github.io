// Your recordings (takes): collecting the microphone's sound while you sing, the list, listening back, voice timing, saving.
import { S, $, app } from '../state.js';
import { ensureCtx } from '../sound.js';
import { songTime, visTime } from '../time.js';
import { FB, busyAt, centsDiff, grade, tgNear } from '../target.js';
import { fmtT } from '../lib/format.js';
import { wavBytes } from '../lib/wav.js';
import { setStatus } from './messages.js';
import { setPlayLbl, startBg, stop, stopBg, updateTime } from './player.js';
import { loopActive } from './loop.js';
import { prepareTempo, tempoReady } from './speed.js';
import { paintTempo } from './beat-editor.js';
import { draw } from './graph.js';
import { mediaOff, mediaOn } from './media.js';
import { setDelay } from './delays.js';

const MAX_TAKES = 15,
  MAX_SECONDS = 1500, // of all takes together: they are kept in memory
  MIN_SECONDS = 1.5;

// a take belongs to the song it was sung to: over another song's backing or melody it makes no sense
const songNow = () => ({ song: $('#songName').textContent, part: S.curPart || S.part });
export function ofThisSong(k) {
  const now = songNow();
  return k.song === now.song && k.part === now.part;
}

// ----- recording: a take runs from Play (or the start of a loop) to Pause (or its end) -----

// a piece of the microphone's sound: t = its start on the sound clock, d = its samples
export function onRecChunk(t, d) {
  const sr = S.ctx.sampleRate,
    end = t + d.length / sr;
  if (S.cal && end >= S.cal.from && t <= S.cal.to) S.cal.chunks.push({ t, d: d.slice() });
  for (const k of S.pending) {
    const a = Math.max(t, k.ctx0),
      b = Math.min(end, k.ctxEnd);
    if (b > a) k.chunks.push(d.subarray(Math.round((a - t) * sr), Math.round((b - t) * sr)));
  }
}
export function beginTake() {
  if (!S.mic || !$('#recOn').checked || S.tap) return;
  S.pending.push({
    ...songNow(),
    ctx0: S.startAt,
    ctxEnd: Infinity,
    song0: S.pos0 - S.delay * S.rate,
    rate: S.rate,
    delay: S.delay,
    chunks: [],
    stat0: { ...S.stat },
  });
}
export function endTake() {
  const open = S.pending.filter((k) => k.ctxEnd === Infinity);
  if (!open.length) return;
  const now = S.ctx.currentTime;
  for (const k of open) {
    const s = loopActive() ? S.pass : { n: S.stat.n - k.stat0.n, hit: S.stat.hit - k.stat0.hit };
    k.ctxEnd = now;
    k.score = score(s);
    k.song1 = k.song0 + (now - k.ctx0) * k.rate;
    k.pts = S.pts.filter((p) => p.t >= k.song0 - 0.05 && p.t <= k.song1 + 0.05).map((p) => ({ ...p }));
  }
  setTimeout(finishTakes, 400); // the last pieces of sound are still on their way
}
const score = ({ n, hit }) => (n >= 20 ? Math.round((100 * hit) / n) : null);
function finishTakes() {
  const done = S.pending.filter((k) => k.ctxEnd !== Infinity),
    sr = S.ctx.sampleRate;
  S.pending = S.pending.filter((k) => k.ctxEnd === Infinity);
  for (const { song, part, song0, song1, rate, delay, score, pts, chunks } of done) {
    const n = chunks.reduce((a, c) => a + c.length, 0);
    if (n < sr * MIN_SECONDS) continue;
    const data = new Float32Array(n);
    let at = 0;
    for (const c of chunks) {
      data.set(c, at);
      at += c.length;
    }
    S.takes.push({ no: ++S.takeNo, song, part, song0, song1, rate, delay, delay0: delay, score, pts, data, sr });
  }
  dropOldTakes(sr);
  renderTakes();
}
function dropOldTakes(sr) {
  let total = 0;
  for (let i = S.takes.length - 1; i >= 0; i--) {
    total += S.takes[i].data.length;
    const newest = i === S.takes.length - 1; // always kept, however long it is
    if (i < S.takes.length - MAX_TAKES || (total > sr * MAX_SECONDS && !newest)) {
      S.takes.splice(0, i + 1);
      return;
    }
  }
}

// ----- the list, newest first -----
export function renderTakes() {
  const n = S.takes.length;
  $('#takesPanel').hidden = !n;
  $('#takeCount').textContent = n ? '(' + n + ')' : '';
  $('#takeList').replaceChildren(...S.takes.map(takeRow).reverse());
  if (aligned && !ofThisSong(aligned)) {
    aligned = null;
    $('#alignRow').hidden = true;
  }
}
function takeRow(k) {
  const row = document.createElement('div'),
    here = ofThisSong(k),
    facts = [fmtT(Math.max(0, k.song0)) + '–' + fmtT(k.song1), Math.round(k.data.length / k.sr) + ' s'];
  if (k.rate !== 1) facts.push('tempo ' + Math.round(k.rate * 100) + '%');
  if (k.score != null) facts.push(k.score + '% on pitch');
  row.className = 'take' + (S.review && S.review.take === k ? ' now' : '');
  row.innerHTML = `<div class="take-info"><b>Take ${k.no}</b><span></span></div>`;
  row.querySelector('span').textContent =
    facts.join(' · ') + (here ? '' : ' · of “' + k.song + '”: open that song to listen');
  const button = (label, run) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    b.addEventListener('click', run);
    row.appendChild(b);
  };
  if (here) {
    button('Voice only', () => reviewTake(k, VOICE));
    button('With backing', () => reviewTake(k, BACKING));
    button('Like the choir', () => reviewTake(k, CHOIR));
  }
  button('Save', () => saveTake(k));
  return row;
}

// ----- listening back -----
const VOICE = 'voice',
  BACKING = 'backing';
export const CHOIR = 'choir'; // you, the part's voice and the backing together
const SAYS = {
  [VOICE]: ', your voice only.',
  [BACKING]: ' with the backing.',
  [CHOIR]: ' with the voice and the backing, like singing in the choir.',
};
// the take's sound, and how much louder it must be to be heard next to the song
function takeSound(k) {
  if (k.buf) return;
  k.buf = new AudioBuffer({ numberOfChannels: 1, length: k.data.length, sampleRate: k.sr });
  k.buf.copyToChannel(k.data, 0);
  let e = 0,
    n = 0;
  for (let i = 0; i < k.data.length; i += 4) {
    e += k.data[i] * k.data[i];
    n++;
  }
  const rms = Math.sqrt(e / Math.max(1, n));
  k.gain = rms > 1e-5 ? Math.min(20, 0.08 / rms) : 1;
}
// from: seconds into the take; until: the song time where it ends (else the whole take)
let asked = 0;
export async function reviewTake(k, mode, from = 0, until = null) {
  stop();
  const ctx = ensureCtx(),
    me = ++asked;
  if (ctx.state !== 'running') await ctx.resume();
  if (mode !== VOICE && k.rate !== S.rate) {
    S.rate = k.rate;
    paintTempo();
  }
  if (mode !== VOICE && !tempoReady(true) && !(await prepareTempo({ whole: true }))) {
    paintTempo();
    return;
  }
  // preparing the speed takes a moment: another take, Play or another song since then wins
  if (me !== asked || S.playing || S.review || !ofThisSong(k)) return;
  takeSound(k);
  const at = ctx.currentTime + 0.08,
    voiceOff = Math.max(from, k.song0 < 0 ? -k.song0 / k.rate : 0),
    song0 = k.song0 + voiceOff * k.rate,
    nodes = [];
  const sound = (buffer, offset, gain, out) => {
    const s = ctx.createBufferSource(),
      g = ctx.createGain();
    s.buffer = buffer;
    g.gain.value = gain;
    s.connect(g).connect(out);
    s.start(at, offset);
    nodes.push(s, g);
  };
  sound(k.buf, voiceOff, k.gain, S.limiter);
  if (mode !== VOICE) {
    const slow = k.rate !== 1 ? S.stretch : null,
      guide = slow ? slow.guide : S.guideBuf,
      back = slow ? slow.back : S.backBuf,
      offset = slow ? song0 / k.rate : song0;
    if (mode === CHOIR) {
      // at their volume settings, heard even if Voice was switched off while you sang
      if (guide) sound(guide, offset, +$('#volGuide').value * (S.normGuide || 1), S.limiter);
      if (back) sound(back, offset, +$('#volBack').value * (S.normBack || 1), S.limiter);
    } else if (back) sound(back, offset, 1, S.gBack);
    else if (guide) sound(guide, offset, 0.5, S.gGuide); // no backing: the part's voice, quieter
  }
  const end = at + (k.buf.duration - voiceOff);
  S.review = { take: k, mode, at, song0, rate: k.rate, voiceOff, end, until, nodes };
  showAlign(k);
  setPlayLbl('Stop listening');
  setStatus('Playing take ' + k.no + SAYS[mode]);
  renderTakes();
  startBg();
  mediaOn();
  requestAnimationFrame(reviewTick);
}
function reviewTick() {
  const r = S.review;
  if (!r) return;
  if (!document.hidden) {
    if (S.ctx.currentTime >= r.end || (r.until != null && songTime() >= r.until)) {
      stopReview();
      return;
    }
    updateTime();
    draw();
  }
  requestAnimationFrame(reviewTick);
}
export function stopReview() {
  if (!S.review) return;
  app.bgIdleSoon();
  stopBg();
  mediaOff();
  S.pos = Math.min(S.dur, visTime());
  S.review.nodes.forEach((n) => {
    try {
      n.stop && n.stop();
    } catch (e) {}
    n.disconnect();
  });
  S.review = null;
  setPlayLbl('Play');
  setStatus('Stopped.');
  renderTakes();
  updateTime();
  draw();
}

// ----- voice timing: a take that sounds early or late against the song is moved; the pitch line and the score follow -----
let aligned = null, // the take the slider belongs to
  alignTimer = null;
const signed = (ms) => (ms > 0 ? '+' : '') + ms + ' ms';
function showAlign(k) {
  aligned = k;
  $('#alignRow').hidden = false;
  $('#alignLbl').textContent = 'Voice timing for take ' + k.no;
  const later = Math.round((k.delay0 - k.delay) * 1000);
  $('#alignR').value = String(Math.max(-300, Math.min(300, later)));
  $('#alignV').textContent = signed(later);
}
function setTakeDelay(k, delay) {
  const shift = (k.delay - delay) * k.rate; // in song time
  if (Math.abs(shift) < 1e-6) return;
  k.delay = delay;
  k.song0 += shift;
  k.song1 += shift;
  const s = { n: 0, hit: 0 };
  for (const p of k.pts) {
    p.t += shift;
    const target = isNaN(p.m) ? NaN : tgNear(p.t, p.m);
    p.c = isNaN(target) ? null : grade(centsDiff(p.m, target), busyAt(p.t) ? FB().busy : 1);
    if (p.c) s.n++;
    if (p.c === 'good') s.hit++;
  }
  k.score = score(s);
}
function onAlign() {
  const k = aligned;
  if (!k) return;
  const later = +$('#alignR').value;
  $('#alignV').textContent = signed(later);
  setTakeDelay(k, k.delay0 - later / 1000);
  draw();
  clearTimeout(alignTimer);
  // heard at once: playing goes on from the same place in your voice
  alignTimer = setTimeout(() => {
    const r = S.review;
    if (r && r.take === k) reviewTake(k, r.mode, Math.max(0, r.voiceOff + S.ctx.currentTime - r.at));
    else renderTakes();
  }, 250);
}

function saveTake(k) {
  takeSound(k);
  const name = (k.song || 'Part Coach').replace(/[\\/:*?"<>|]/g, '') + ' - take ' + k.no + '.wav',
    a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([wavBytes(k.data, k.sr, k.gain)], { type: 'audio/wav' }));
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    URL.revokeObjectURL(a.href);
    a.remove();
  }, 2000);
  setStatus('Saved ' + name + ' to your downloads.');
}

// called once at the start
export function initTakes() {
  try {
    const on = localStorage.getItem('pc-rec-on');
    if (on != null) $('#recOn').checked = on === '1';
  } catch (e) {}
  $('#recOn').addEventListener('change', (e) => {
    try {
      localStorage.setItem('pc-rec-on', e.target.checked ? '1' : '0');
    } catch (x) {}
  });
  $('#alignR').addEventListener('input', onAlign);
  $('#alignUse').addEventListener('click', () => {
    if (!aligned) return;
    const ms = setDelay(aligned.delay * 1000);
    setStatus('Delay compensation set to ' + ms + ' ms for new recordings and live scoring.');
  });
}
