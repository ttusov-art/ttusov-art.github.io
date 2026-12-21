// Playing: Play, Pause, jumping, the loop going round, and what happens in every frame while a song runs.
import { practiceLoopDone } from './practice.js';
import { scoreOnsets } from '../timing.js';
import { checkPracticeLine } from './checkup-report.js';
import { checkupFinish } from './checkup.js';
import { showResult } from './last-run.js';
import { beginTake, endTake, playTake, recordsNow, stopReview } from './takes.js';
import { sheetFollow } from './sheet.js';
import { hqOk, hqRange, prepareTempo, tempoReady } from './speed.js';
import { playNextSong } from './playlist.js';
import { metCancel, metSchedule } from './metronome.js';
import { setStatus } from './messages.js';
import { mediaOff, mediaOn, screenOff, screenOn } from './media.js';
import { updateLyricBar } from './lyric-editor.js';
import { inLoop, loopActive, loopStart, updateLoopUI } from './loop.js';
import { keyFollow } from './key-column.js';
import { startTone, stopTone, updateTone } from './guide-tone.js';
import { draw } from './graph.js';
import { beatSegCheck } from './beat-editor.js';
import { inTake, songTime, visTime } from '../time.js';
import { ANA_LAG, FB, busyAt, centsDiff, grade, lowerOnset, targetAt, tgNear } from '../target.js';
import { S, $, app } from '../state.js';
import { ensureCtx } from '../sound.js';
import { micPitch, startMic } from '../mic.js';
import { median, noteName } from '../lib/pitch.js';
import { fmtT } from '../lib/format.js';
import { endTipHide, endTipMaybe } from './admin.js';
// ===== playback =====
export async function play() {
  if (S.study) {
    if (!S.review) playTake(); // a take is open: Play listens to it (js/ui/takes.js)
    return;
  }
  S.dotS = null;
  S.playYou = null;
  if (!$('#endTip').hidden) endTipHide();
  if (S.playing) return;
  if (!S.guideBuf && !S.backBuf) {
    setStatus('Load a song first.', true);
    return;
  }
  const ctx = ensureCtx();
  if (ctx.state !== 'running') await ctx.resume();
  if ($('#micOn').checked && !S.mic) {
    const ok = await startMic();
    if (!ok) $('#micOn').checked = false;
    app.paintMic();
  }
  if (!tempoReady()) {
    const ok = await prepareTempo();
    if (!ok) return;
  }
  if (S.playing) return; // Play pressed again while the speed was being prepared: start only once
  if (S.pos >= S.dur - 0.05) S.pos = 0;
  if (loopActive()) {
    const st = loopStart();
    if (S.pos < st - 0.01 || S.pos >= S.loop.b) S.pos = st;
    S.pass = { n: 0, hit: 0, sum: 0 };
  }
  startSources(S.pos);
  beginTake();
  startTone();
  S.playing = true;
  S.pts = S.pts.filter((p) => p.t < S.pos - 0.02);
  S.micHist = [];
  S.runFrom = S.pos;
  if (!S.ckKeep) $('#anaBox') && ($('#anaBox').hidden = true); // a check-up report stays while you practise its phrases
  if (S.pos < 0.5) {
    S.stat = { n: 0, hit: 0, sum: 0 };
    S.timStat = { n: 0, good: 0, list: [] };
  }
  S.tim.next = lowerOnset(S.pos - S.delay * S.rate + 0.05);
  for (const k of [...S.tim.res.keys()]) if (k >= S.tim.next) S.tim.res.delete(k);
  S.timPass = { n: 0, good: 0 };
  setPlayLbl('Pause');
  if (!S.ckKeep) $('#result').hidden = true;
  setStatus(S.mic ? 'Listening. Sing along with the target line.' : 'Playing without the microphone.');
  startBg();
  mediaOn();
  screenOn();
  startTicking();
}
function startSources(pos) {
  const ctx = S.ctx;
  S.srcs.forEach((s) => {
    try {
      s.stop();
    } catch (e) {}
    s.disconnect();
  });
  S.srcs = [];
  const at = ctx.currentTime + 0.06;
  let st = null,
    off0 = 0;
  clearTimeout(S.hqEndT);
  const tok = (S.hqTok = (S.hqTok || 0) + 1);
  if (S.rate !== 1) {
    const R = hqRange(),
      h = S.stretchHQ;
    if (R && hqOk(R) && pos >= h.s0 - 0.01 && pos < h.s1 - 0.15) {
      st = h;
      off0 = h.s0;
      // the loop's own sound ends a little after the loop: if the loop is switched off meanwhile, carry on with the whole song
      S.hqEndT = setTimeout(
        () => {
          if (S.playing && S.hqTok === tok) {
            const t = songTime();
            stop();
            S.pos = t;
            prepareTempo().then((ok) => {
              if (ok) play();
            });
          }
        },
        Math.max(0, ((h.s1 - 0.15 - pos) / S.rate) * 1000) + 60,
      );
    } else if (S.stretch && S.stretch.rate === S.rate) st = S.stretch;
    else {
      setTimeout(() => {
        if (!S.playing) return;
        const t = songTime();
        stop();
        S.pos = t;
        prepareTempo().then((ok) => {
          if (ok) play();
        });
      }, 0);
      S.startAt = at;
      S.pos0 = pos;
      return;
    }
  }
  for (const [orig, str, g] of [
    [S.guideBuf, st && st.guide, S.gGuide],
    [S.backBuf, st && st.back, S.gBack],
  ]) {
    if (!orig || pos >= orig.duration) continue;
    const buf = st ? str : orig;
    if (!buf) continue;
    const s = ctx.createBufferSource();
    s.buffer = buf;
    s.connect(g);
    s.start(at, st ? (pos - off0) / S.rate : pos);
    S.srcs.push(s);
  }
  S.startAt = at;
  S.pos0 = pos;
}
export function stop() {
  if (S.review) {
    stopReview();
    return;
  }
  if (!S.playing) return;
  app.bgIdleSoon();
  metCancel();
  endTake();
  S.pos = Math.min(S.dur, visTime());
  S.playing = false;
  app.savePos();
  S.srcs.forEach((s) => {
    try {
      s.stop();
    } catch (e) {}
    s.disconnect();
  });
  S.srcs = [];
  stopTone();
  setPlayLbl('Play');
  screenOff();
  stopBg();
  mediaOff();
  S.runTo = S.pos;
  if (S.ckKeep) checkPracticeLine();
  else showResult();
  updateTime();
  draw(); // practising from a report: a quick run, the report is not replaced
}
export function seek(t) {
  const was = S.playing;
  if (was) stop();
  S.pos = inTake(Math.max(0, Math.min(S.dur, t)));
  if (was) play();
  else {
    updateTime();
    draw();
  }
}
export function resetRun(clearPts) {
  S.ckKeep = false;
  if (clearPts) {
    S.pts = [];
    S.tim.res = new Map();
  }
  S.stat = { n: 0, hit: 0, sum: 0 };
  S.timStat = { n: 0, good: 0, list: [] };
  $('#rScore').textContent = '–';
  $('#rTime').textContent = '–';
  $('#result').hidden = true;
}
export function updateTime() {
  beatSegCheck();
  sheetFollow();
  $('#time').textContent = fmtT(songTime()) + ' / ' + fmtT(S.dur);
  if (!S.playing) {
    const m = targetNoteNear(songTime());
    $('#rTarget').textContent = m == null ? '–' : noteName(m);
  }
}
// the target note at t, or the next one coming up (for the Target box)
export function targetNoteNear(t) {
  if (!S.tT) return null;
  const v = targetAt(t);
  if (!isNaN(v)) return Math.round(v);
  let i = 0;
  while (i < S.tT.length && S.tT[i] < t) i++;
  for (; i < S.tT.length; i++) if (!isNaN(S.tM[i])) return Math.round(S.tM[i]);
  return null;
}

export function loopRestart() {
  if (practiceLoopDone()) return; // practice: after the set repeats, on to the next bookmark
  endTake();
  const L = S.loop;
  if (S.pass.n >= 20) {
    S.passes.push(Math.round((100 * S.pass.hit) / S.pass.n));
    S.tPasses.push(S.timPass.n ? Math.round((100 * S.timPass.good) / S.timPass.n) : null);
  }
  S.ghost = S.pts.filter((p) => p.t >= L.a - 0.05 && p.t <= L.b + 0.05);
  const st = loopStart();
  S.pts = S.pts.filter((p) => p.t < st - 0.02 || p.t > L.b + 0.05);
  S.pass = { n: 0, hit: 0, sum: 0 };
  S.micHist = [];
  S.timPass = { n: 0, good: 0 };
  S.tim.next = lowerOnset(st);
  for (const k of [...S.tim.res.keys()]) {
    const o = S.onsets[k];
    if (o && o.t >= st - 0.05 && o.t <= L.b + 0.05) S.tim.res.delete(k);
  }
  startSources(st);
  beginTake();
  updateLoopUI();
}
// play button label, mirrored on the editor's play button
// t: 'Play', 'Pause' or 'Stop listening'. In Practise Play also records (3.2.33): it says so, with a red dot, and
// while it records it shows a square: Stop recording. Called again when the tab, the microphone or an open take changes.
let lastLbl = 'Play';
export function setPlayLbl(t = lastLbl) {
  lastLbl = t;
  const rec = recordsNow() && (t === 'Play' || (t === 'Pause' && S.playing)),
    shown = !rec ? t : t === 'Play' ? 'Sing and record' : 'Stop recording';
  $('#playLbl').innerHTML =
    t === 'Play'
      ? '<svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.5v15l13-7.5z" fill="currentColor"/></svg>'
      : rec
        ? '<svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor"/></svg>'
        : '<svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="4.5" width="4.2" height="15" rx="1" fill="currentColor"/><rect x="13.8" y="4.5" width="4.2" height="15" rx="1" fill="currentColor"/></svg>';
  $('#play').classList.toggle('rec', rec);
  $('#play').setAttribute('aria-label', shown);
  $('#play').title = shown + ' (Space)';
  if (S.tap) {
    S.lyrBarKey = null;
    setTimeout(() => updateLyricBar(songTime()), 0);
  }
  {
    const sp = document.getElementById('sheetPlay');
    if (sp) {
      sp.innerHTML =
        t === 'Play'
          ? '<svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.5v15l13-7.5z" fill="currentColor"/></svg>'
          : '<svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="4.5" width="4.2" height="15" rx="1" fill="currentColor"/><rect x="13.8" y="4.5" width="4.2" height="15" rx="1" fill="currentColor"/></svg>';
      sp.setAttribute('aria-label', t);
    }
  }
  const b = document.getElementById('edPlay');
  if (b) b.textContent = (t === 'Play' ? '▶ ' : '⏸ ') + t;
}
// ===== main loop =====
let frame = 0; // the next frame that is asked for; only ever one, however often Play and Pause follow each other
function startTicking() {
  cancelAnimationFrame(frame);
  frame = requestAnimationFrame(tick);
}
function tick() {
  beatSegCheck();
  if (!S.playing) return;
  sheetFollow();
  if (!document.hidden) step();
  if (S.playing) startTicking();
}
// the dot at the playhead while singing: smoothed, and held through short gaps, so it glides instead of flickering
function dotFeed(m) {
  const now = performance.now(),
    d = S.dotS;
  if (isNaN(m)) {
    if (d && now - d.at > 350) S.playYou = null;
    return;
  } // a short unvoiced moment (a consonant, a breath): keep the dot where it was
  if (!d || now - d.at > 350 || Math.abs(m - d.m) > 2.5)
    S.dotS = { m, at: now }; // new note or a big leap: jump straight there
  else {
    const a = Math.abs(m - d.m);
    d.m += (m - d.m) * (a > 0.9 ? 0.5 : 0.18);
    d.at = now;
  } // a step to the next note follows quickly; vibrato and wobble stay calm
  S.playYou = { m: S.dotS.m };
}
export function step() {
  if (!S.playing) return;
  const now = songTime();
  if (S.check && now >= S.check.b - 0.05) {
    stop();
    checkupFinish();
    return;
  } // check-up: the chosen stretch is sung
  if (loopActive() && now >= S.loop.b) {
    loopRestart();
    return;
  }
  if (now >= S.dur - 0.02) {
    stop();
    S.pos = S.dur;
    updateTime();
    endTipMaybe();
    if (
      (S.pmode === 'part' || S.pmode === 'partloop' || S.pmode === 'shuffle') &&
      !(S.editMode || S.tap || S.sug || S.prac)
    )
      playNextSong();
    return;
  } // while editing: stay on this song
  let you = NaN;
  updateTone(now);
  metSchedule(now);
  if (S.targetHold) {
    const v = targetAt(now);
    keyFollow(isNaN(v) ? null : Math.round(v));
  }
  if (S.mic) {
    const raw = micPitch(micRef(now - (S.delay + ANA_LAG) * S.rate));
    if (!isNaN(raw)) S.micLast = { m: raw, at: performance.now() };
    S.micHist.push(raw);
    if (S.micHist.length > 5) S.micHist.shift();
    const ok = S.micHist.filter((v) => !isNaN(v));
    if (!isNaN(raw) && ok.length >= 3) {
      you = median(ok);
    }
    const tSung = now - (S.delay + ANA_LAG) * S.rate;
    if (!isNaN(you) && tSung >= 0) {
      const tg = tgNear(tSung, you);
      let c = null;
      if (!isNaN(tg)) {
        const d = centsDiff(you, tg);
        c = grade(d, busyAt(tSung) ? FB().busy : 1);
        S.stat.n++;
        S.stat.sum += d;
        if (c === 'good') S.stat.hit++;
        if (loopActive() && inLoop(tSung)) {
          S.pass.n++;
          S.pass.sum += d;
          if (c === 'good') S.pass.hit++;
        }
      }
      S.pts.push({ t: tSung, m: you, c });
      dotFeed(you);
    } else {
      dotFeed(NaN);
      if (tSung >= 0) S.pts.push({ t: tSung, m: NaN, c: null });
    }
    scoreOnsets(tSung, (t) => loopActive() && inLoop(t));
  } else S.playYou = null;
  // readout
  // the target note: the one under the playhead, as the graph shows it (Picture delay, 3.2.18); before, it waited for the
  // Voice delay too and changed later than the graph. The cents below still compare your voice with the note you sang against.
  const tgHead = targetAt(visTime());
  $('#rTarget').textContent = isNaN(tgHead) ? '–' : noteName(Math.round(tgHead));
  const tgShow = targetAt(now - (S.delay + ANA_LAG) * S.rate);
  const ry = $('#rYou'),
    rc = $('#rCents');
  if (!isNaN(you)) {
    ry.textContent = noteName(Math.round(you));
    if (!isNaN(tgShow)) {
      const d = Math.round(centsDiff(you, tgShow));
      rc.textContent = (d > 0 ? '+' : d < 0 ? '−' : '±') + Math.abs(d) + ' ¢';
      rc.className = 'c-' + grade(d);
    } else {
      rc.textContent = '–';
      rc.className = '';
    }
  } else {
    ry.textContent = '–';
    rc.textContent = '–';
    rc.className = '';
  }
  if (document.hidden) return;
  const st = loopActive() ? S.pass : S.stat;
  $('#rScore').textContent = st.n > 20 ? Math.round((100 * st.hit) / st.n) + '%' : '–';
  const ts = loopActive() ? S.timPass : S.timStat;
  $('#rTime').textContent = ts.n >= 2 ? Math.round((100 * ts.good) / ts.n) + '%' : '–';
  updateTime();
  draw();
}
// background driver: keeps the song logic running while the screen is off
export function startBg() {
  stopBg();
  S.bg = setInterval(() => {
    if (!document.hidden) return;
    if (S.playing) step();
    else if (S.review && S.ctx.currentTime >= S.review.end) stopReview();
  }, 40);
}
export function stopBg() {
  if (S.bg) {
    clearInterval(S.bg);
    S.bg = null;
  }
}
// what the voice is expected to be near: the target note, else the note just heard (a fresh start is taken as it comes)
export function micRef(t) {
  const tg = t != null ? targetAt(t) : NaN;
  if (!isNaN(tg)) return tg;
  if (S.micLast && performance.now() - S.micLast.at < 1500) return S.micLast.m;
  return null;
}

// called once at the start
export function initPlayer() {
  $('#play').addEventListener('click', () => (S.playing || S.review ? stop() : play()));
  $('#restart').addEventListener('click', () => {
    if (S.study) {
      // an open take: back to its start, and it goes on playing if it played (3.2.34)
      const was = !!S.review;
      if (was) stop();
      S.pos = inTake(0);
      if (was) play();
      else {
        updateTime();
        draw();
      }
      return;
    }
    const was = S.playing;
    if (was) stop();
    resetRun(true);
    S.pos = 0;
    if (was) play();
    else {
      updateTime();
      draw();
    }
  });
}
