// Your recordings (takes): collecting the microphone's sound while you sing, the list, listening back, voice timing.
// A take opened from the list is studied on the graph (3.2.29): S.study = that take. Its pitch line stays on the graph,
// the view fits it and cannot leave it (inTake() in time.js), and Play plays it: your voice, plus the part's voice and
// the backing as the Voice and Backing switches say. Closing it brings back your zoom.
// Repeats (a bookmark playthrough, a loop) come together in one entry: sessions.js (3.2.47).
import { S, $, app } from '../state.js';
import { ensureCtx } from '../sound.js';
import { inTake, songTime, visTime } from '../time.js';
import { FB, busyAt, centsDiff, grade, tgNear } from '../target.js';
import { fmtT } from '../lib/format.js';
import { setStatus } from './messages.js';
import { setPlayLbl, startBg, stop, stopBg, updateTime } from './player.js';
import { prepareTempo, tempoReady } from './speed.js';
import { paintTempo } from './beat-editor.js';
import { draw, setWin } from './graph.js';
import { lane } from './lane-box.js';
import { mediaOff, mediaOn } from './media.js';
import { graded, insightsBox, takeStat } from './take-insights.js';
import { stopPractice } from './practice.js';
import { addRepeat, moveRepeat, recordingsOf, sessionBox, sessionFacts, sessionNow, sungWhole } from './sessions.js';

const MAX_TAKES = 15,
  MAX_SECONDS = 1500, // of all takes together: they are kept in memory
  MIN_SECONDS = 1.5,
  MIN_REPEAT = 0.5; // in a session: a short passage counts too

// a take belongs to the song it was sung to: over another song's backing or melody it makes no sense
const songNow = () => ({ song: $('#songName').textContent, part: S.curPart || S.part });
export function ofThisSong(k) {
  const now = songNow();
  return k.song === now.song && k.part === now.part;
}

// what the messages call it: "Take 3", or "★ First verse, last repeat" from a session
const nameOf = (k) => k.name || 'Take ' + k.no;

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
// Play records in Practise (3.2.33, Tõnis's wish: Play and REC are one button there): every run with the microphone on
// is a take. Listen and the Editor never record; a check-up always does, whatever tab is open while it runs.
// A warm-up is not recorded (3.5.3, Tõnis's wish): it is about how it feels, and it would push out takes of songs.
const warmingUp = () => !!(S.cur && S.cur.warmup);
export const recordsNow = () => !!S.check || (S.mode === 'practise' && !S.study && !warmingUp() && $('#micOn').checked);
// again: the loop comes round
export function beginTake(again) {
  const session = sessionNow(again);
  if (!S.mic || !recordsNow() || S.tap) return;
  S.pending.push({
    ...songNow(),
    ctx0: S.startAt,
    ctxEnd: Infinity,
    song0: S.pos0 - S.delay * S.rate,
    rate: S.rate,
    delay: S.delay,
    chunks: [],
    session,
    tim0: S.timStat.list.length, // a repeat has only its own note starts
    list0: S.timStat.list,
  });
}
export function endTake() {
  const open = S.pending.filter((k) => k.ctxEnd === Infinity);
  if (!open.length) return;
  const now = S.ctx.currentTime;
  for (const k of open) {
    k.ctxEnd = now;
    k.song1 = k.song0 + (now - k.ctx0) * k.rate;
    k.pts = S.pts.filter((p) => p.t >= k.song0 - 0.05 && p.t <= k.song1 + 0.05).map((p) => ({ ...p }));
    // its note starts, as you sang them last (a loop sings them again each round): for its insights (3.2.31)
    const own = k.session && k.list0 === S.timStat.list ? S.timStat.list.slice(k.tim0) : S.timStat.list;
    const tim = new Map(own.filter((x) => x.t >= k.song0 && x.t <= k.song1).map((x) => [x.t, x.off]));
    k.tim = [...tim].map(([t, off]) => ({ t, off }));
    // the numbers of a repeat now: in a moment the next bookmark may have opened another song
    if (k.session) k.rep = { g: graded(k.pts), tim: k.tim.map((x) => ({ ...x })), full: sungWhole(k), rate: k.rate, delay: k.delay };
  }
  setTimeout(finishTakes, 400); // the last pieces of sound are still on their way
}
function finishTakes() {
  const done = S.pending.filter((k) => k.ctxEnd !== Infinity),
    sr = S.ctx.sampleRate;
  S.pending = S.pending.filter((k) => k.ctxEnd === Infinity);
  for (const { song, part, song0, song1, rate, delay, pts, tim, chunks, session, rep } of done) {
    const n = chunks.reduce((a, c) => a + c.length, 0);
    if (n < sr * (session ? MIN_REPEAT : MIN_SECONDS)) continue;
    const data = new Float32Array(n);
    let at = 0;
    for (const c of chunks) {
      data.set(c, at);
      at += c.length;
    }
    const k = { song, part, song0, song1, rate, delay, pts, tim, data, sr };
    if (session) addRepeat(session, k, rep, n >= sr * MIN_SECONDS);
    else S.takes.push({ no: ++S.takeNo, ...k });
  }
  for (const k of S.takes) followOne(k); // the delay may have changed while it was recorded
  dropOldTakes(sr);
  renderTakes();
}
function dropOldTakes(sr) {
  let total = 0;
  for (let i = S.takes.length - 1; i >= 0; i--) {
    for (const k of recordingsOf(S.takes[i])) total += k.data.length;
    const newest = i === S.takes.length - 1; // always kept, however long it is
    if (i < S.takes.length - MAX_TAKES || (total > sr * MAX_SECONDS && !newest)) {
      S.takes.splice(0, i + 1);
      return;
    }
  }
}

// ----- the list, newest first -----
export function renderTakes() {
  if (S.study && (!S.takes.some((k) => recordingsOf(k).includes(S.study)) || !ofThisSong(S.study))) closeTake(); // dropped, or another song is open
  const n = S.takes.length;
  $('#takesPanel').hidden = !n;
  $('#takeCount').textContent = n ? '(' + n + ')' : '';
  $('#takeList').replaceChildren(...S.takes.map((k) => (k.parts ? sessionRow(k) : takeRow(k))).reverse());
}
function takeRow(k) {
  const row = document.createElement('div'),
    here = ofThisSong(k),
    open = S.study === k,
    facts = [fmtT(Math.max(0, k.song0)) + '–' + fmtT(k.song1), Math.round(k.data.length / k.sr) + ' s'];
  if (k.rate !== 1) facts.push('tempo ' + Math.round(k.rate * 100) + '%');
  const st = takeStat(k); // the same moments as the summary under the open take
  if (here && st.n >= 30) facts.push(Math.round((100 * st.hit) / st.n) + '% on pitch');
  row.className = 'take' + (open ? ' open' : '');
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'take-open';
  b.innerHTML = '<b></b><span></span>';
  b.querySelector('b').textContent = 'Take ' + k.no;
  b.querySelector('span').textContent = facts.join(' · ') + (here ? '' : ' · of “' + k.song + '”: open that song to look at it');
  b.disabled = !here;
  b.setAttribute('aria-pressed', String(open));
  b.title = open ? 'Close this take (Esc)' : 'Open this take on the graph: see your pitch line and listen with Play';
  b.addEventListener('click', () => (S.study === k ? closeTake() : openTake(k)));
  row.appendChild(b);
  if (open) row.appendChild(insightsBox(k, { listen: (x) => listenPart(k, x) })); // how it went (3.2.31; one summary since 3.2.35)
  return row;
}

// a session opens its summary; with one passage (a loop) its last repeat comes on the graph at once
let openSession = null;
const inSession = (s, k) => !!s && !!k && recordingsOf(s).includes(k);
function sessionRow(s) {
  const row = document.createElement('div'),
    b = document.createElement('button'),
    open = openSession === s;
  row.className = 'take' + (open ? ' open' : '');
  b.type = 'button';
  b.className = 'take-open';
  b.innerHTML = '<b></b><span></span>';
  b.querySelector('b').textContent = s.kind + ' ' + s.no;
  b.querySelector('span').textContent = sessionFacts(s);
  b.setAttribute('aria-pressed', String(open));
  b.title = open ? 'Close this session' : 'See how the whole session went';
  b.addEventListener('click', () => toggleSession(s));
  row.append(b);
  const listen = (p) => {
    openTake(p.last);
    playTake();
  };
  if (open) row.append(sessionBox(s, { isHere: ofThisSong, listen }));
  return row;
}
function toggleSession(s) {
  const was = openSession === s;
  if (S.study) closeTake();
  openSession = was ? null : s;
  const only = s.parts.length === 1 && s.parts[0].last;
  if (!was && only && ofThisSong(only)) openTake(only);
  else renderTakes();
}

// ----- studying one take on the graph -----
export function openTake(k) {
  if (!ofThisSong(k)) return;
  stopPractice(true); // a paused playthrough would go on in the middle of listening
  if (!inSession(openSession, k)) openSession = null;
  stop(); // a song or another take that plays
  if (!S.study) S.studyWin = S.win; // your zoom, brought back on Close
  S.study = k;
  // the whole take from the playhead (30 % from the left) to the right edge
  setWin(Math.max(2, ((k.song1 - Math.max(0, k.song0)) / (1 - lane.head)) * 1.04));
  S.pos = inTake(Math.max(0, k.song0));
  $('#studyBar').hidden = false;
  studyLook(true);
  setPlayLbl('Play'); // Play listens now, it does not record
  $('#studyTxt').textContent = nameOf(k) + ' · ' + fmtT(Math.max(0, k.song0)) + '–' + fmtT(k.song1);
  renderTakes();
  updateTime();
  draw();
  $('.lane-wrap').scrollIntoView({ block: 'nearest', behavior: 'smooth' }); // the list is below the graph
  setStatus(nameOf(k) + ' is on the graph. Play listens to it; Voice and Backing add the part and the backing. Close it to sing again.');
}
// an open take shows only what belongs to looking at it (3.2.34): the CSS rule for body.studying in index.html hides the
// song's own controls (other songs, ⋯, Bookmarks, the speed, the microphone, Tone and Click); Start over goes to its start
function studyLook(on) {
  document.body.classList.toggle('studying', on);
  const r = $('#restart'),
    t = on ? 'Back to the start of the take' : 'Start over from the beginning';
  r.setAttribute('aria-label', t);
  r.title = t;
}
export function closeTake() {
  if (!S.study) return;
  if (S.review) stopReview();
  if (openSession && openSession.parts.length === 1) openSession = null; // a loop's summary belongs to its recording
  S.study = null;
  $('#studyBar').hidden = true;
  studyLook(false);
  setPlayLbl('Play'); // Play sings and records again
  setWin(S.studyWin || S.win);
  renderTakes();
  updateTime();
  draw();
  setStatus('Take closed.');
}
// a section from the take's insights: your take there, with Voice and Backing as switched
function listenPart(k, x) {
  if (S.study !== k) return;
  S.pos = inTake(x.a - 0.6);
  reviewTake(k, MIX, Math.max(0, (S.pos - k.song0) / k.rate), Math.min(k.song1, x.b + 0.4));
}
// Play while a take is open: from the playhead, or from its start when the playhead is at its end
export function playTake() {
  const k = S.study;
  if (!k) return;
  if (S.pos >= k.song1 - 0.05) S.pos = Math.max(0, k.song0);
  reviewTake(k, MIX, Math.max(0, (S.pos - k.song0) / k.rate));
}

// ----- listening back -----
export const CHOIR = 'choir'; // you, the part's voice and the backing together (the check-up report)
const MIX = 'mix'; // you, plus the part's voice and the backing as the Voice and Backing switches say (an open take)
const SAYS = {
  [CHOIR]: ' with the voice and the backing, like singing in the choir.',
  [MIX]: '.',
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
  if (k.rate !== S.rate) {
    S.rate = k.rate;
    paintTempo();
  }
  if (!tempoReady(true) && !(await prepareTempo({ whole: true }))) {
    paintTempo();
    return;
  }
  // preparing the speed takes a moment: another take, Play or another song since then wins
  if (me !== asked || S.playing || S.review || !ofThisSong(k) || (S.study && S.study !== k)) return;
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
  sound(k.buf, voiceOff, k.gain, mode === MIX ? S.gTake : S.limiter); // an open take: through the You switch and its volume (3.2.42)
  const slow = k.rate !== 1 ? S.stretch : null,
    guide = slow ? slow.guide : S.guideBuf,
    back = slow ? slow.back : S.backBuf,
    offset = slow ? song0 / k.rate : song0;
  if (mode === CHOIR) {
    // at their volume settings, heard even if Voice was switched off while you sang
    if (guide) sound(guide, offset, +$('#volGuide').value * (S.normGuide || 1), S.limiter);
    if (back) sound(back, offset, +$('#volBack').value * (S.normBack || 1), S.limiter);
  } else {
    // through the switches' own volume: Voice and Backing can be turned on and off while it plays
    if (guide) sound(guide, offset, 1, S.gGuide);
    if (back) sound(back, offset, 1, S.gBack);
  }
  const end = at + (k.buf.duration - voiceOff);
  S.review = { take: k, mode, at, song0, rate: k.rate, voiceOff, end, until, nodes };
  setPlayLbl('Stop listening');
  setStatus('Playing ' + (k.name || 'take ' + k.no) + SAYS[mode]);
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
      stopReview(true);
      return;
    }
    updateTime();
    draw();
  }
  requestAnimationFrame(reviewTick);
}
// ended: it played to its end by itself. An open take then goes back to its start, ready to listen again (3.15.1);
// after Stop, or after one section (until), the playhead stays where it is.
export function stopReview(ended = false) {
  if (!S.review) return;
  const toStart = ended && S.study && S.review.until == null;
  app.bgIdleSoon();
  stopBg();
  mediaOff();
  S.pos = inTake(toStart ? 0 : Math.min(S.dur, visTime()));
  S.review.nodes.forEach((n) => {
    try {
      n.stop && n.stop();
    } catch (e) {} // was stopped already
    n.disconnect();
  });
  S.review = null;
  setPlayLbl('Play');
  setStatus('Stopped.');
  renderTakes();
  updateTime();
  draw();
}

// ----- voice timing (3.2.32): every take follows Delay compensation in Settings (set by hand or by Measure delay).
// When it changes, each take is moved: its pitch line, score and insights follow, and a take that plays goes on
// from the same place in your voice. (Before, each take had its own Voice timing slider.)
let followTimer = null;
function setTakeDelay(k, delay) {
  const shift = (k.delay - delay) * k.rate; // in song time
  if (Math.abs(shift) < 1e-6) return;
  k.delay = delay;
  k.song0 += shift;
  k.song1 += shift;
  const here = ofThisSong(k); // graded only against its own song's line
  for (const p of k.pts) {
    p.t += shift;
    if (!here) continue;
    const target = isNaN(p.m) ? NaN : tgNear(p.t, p.m);
    p.c = isNaN(target) ? null : grade(centsDiff(p.m, target), busyAt(p.t) ? FB().busy : 1); // graded again: the % follows
  }
  for (const x of k.tim || []) if (x.off != null) x.off += shift; // your note starts move with your voice
}
function followOne(k) {
  for (const one of recordingsOf(k)) setTakeDelay(one, S.delay);
  for (const p of k.parts || []) for (const rep of p.reps) moveRepeat(rep, S.delay, ofThisSong(p));
}
export function followDelay() {
  if (!S.takes.length) return;
  for (const k of S.takes) followOne(k);
  if (S.study) $('#studyTxt').textContent = nameOf(S.study) + ' · ' + fmtT(Math.max(0, S.study.song0)) + '–' + fmtT(S.study.song1);
  draw();
  clearTimeout(followTimer);
  // the slider sends many changes: the list (and a take that plays) catch up when it rests
  followTimer = setTimeout(() => {
    const r = S.review;
    if (r) reviewTake(r.take, r.mode, Math.max(0, r.voiceOff + S.ctx.currentTime - r.at), r.until);
    else renderTakes();
  }, 250);
}

// called once at the start
export function initTakes() {
  $('#studyClose').addEventListener('click', closeTake);
}
